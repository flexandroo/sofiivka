import assert from "node:assert/strict";
import { PUBLIC_PRODUCT_IDS, PUBLIC_BRAND_IDS, PUBLIC_BRAND_CATEGORY_SCOPES, REVIEWED_1C_GROUPS } from "../../catalog/public-product-ids.mjs";

export async function run(db) {
  const value = async (sql, args = []) => (await db.query("select " + sql + " as r", args)).rows[0].r;
  const scopes = PUBLIC_BRAND_CATEGORY_SCOPES.map(({ brandId, categoryIds }) => [brandId, categoryIds]);
  for (const [brand, categories] of scopes) {
    for (const category of categories) assert.equal(await value("public._storefront_visible($1,$2)", [brand, category]), true);
    assert.equal(await value("public._storefront_visible($1, 'unlisted')", [brand]), false);
  }
  for (const brand of PUBLIC_BRAND_IDS) assert.equal(await value("public._storefront_visible($1, 'any')", [brand]), true);
  assert.equal(await value("public._storefront_visible('unlisted', 'any')"), false);
  for (const brand of ["baxi", "buderus", "focus"]) {
    assert.equal(await value("(select count(*) from public.categories where public._storefront_visible($1, stable_id))", [brand]), 0, brand);
  }

  await db.exec(`insert into public.products (legacy_id, sku, slug, title, short_title, model, brand_id, primary_category_id,
    amount, price_status, inventory_status, publication_status)
    select 'release-'||b.stable_id, 'TEST-'||b.stable_id, 'release-'||b.stable_id, 'Насос '||b.stable_id, 'Насос', 'TEST',
      b.internal_id, c.internal_id, 150, 'known', 'in_stock', 'published'
    from public.brands b cross join public.categories c
    where b.stable_id in ('ecosoft','grundfos') and c.stable_id='gas-boilers';
    insert into public.catalog_snapshot_releases
      (snapshot_version, contract_version, categories, brands, attribute_definitions, product_count, public_product_count, product_id_hash, ready)
    values ('release', 'test', '[]', '[]', '{}', 2, 2, repeat('0', 64), true);
    insert into public.catalog_snapshot_pointer (singleton, snapshot_version) values (true, 'release')
      on conflict (singleton) do update set snapshot_version = 'release';
    insert into public.catalog_admin_cache_revision (singleton, base_snapshot_version) values (true, 'release')
      on conflict (singleton) do update set base_snapshot_version = 'release', revision = 0;
    select public._admin_refresh_catalog(array_agg(internal_id)) from public.products where legacy_id like 'release-%';`);
  assert.equal(await value("(select count(*) from public.catalog_product_cards)"), 2);
  await db.exec("set role anon");
  const boot = await value("public.get_catalog_bootstrap()");
  assert.deepEqual(boot.storefrontScope, [PUBLIC_PRODUCT_IDS, PUBLIC_BRAND_IDS, scopes]);
  assert.equal(boot.totalProducts, 1);
  assert.equal(boot.categoryCounts["gas-boilers"], 1);
  assert.equal((await value("public.get_catalog_products()")).products.length, 1);
  assert.equal(await value("public.get_catalog_product('release-grundfos')"), null);
  assert.equal(await value("public.get_catalog_product_by_slug('release-grundfos')"), null);
  await assert.rejects(db.query("select * from public._telegram_staff()"), /permission denied/);
  await assert.rejects(db.query("select public.admin_storefront_health()"), /permission denied/);
  const order = (id, paymentMethod, delivery="pickup") => value("public.crm_submit_order($1)", [{
    name: "Тест", phone: "0501122334", items: [{ id, quantity: 1 }], delivery, paymentMethod
  }]);
  await assert.rejects(order("release-grundfos","bank_transfer"), /недоступні/);
  await assert.rejects(order("release-ecosoft","cash_on_delivery"), /спосіб оплати/);
  await assert.rejects(order("release-ecosoft","online"), /спосіб оплати/);
  const placed = await order("release-ecosoft","cash_on_pickup");
  await db.exec("reset role");
  const uid = "00000000-0000-0000-0000-000000000901";
  await db.query("insert into auth.users(id,email) values ($1,'dashboard@example.test')", [uid]);
  await db.query("insert into public.admin_profiles(user_id, name, role) values ($1,'Тест','owner')", [uid]);
  await db.exec("set role authenticated");
  await assert.rejects(db.query("select public.admin_storefront_health()"), /активний профіль/);
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [uid]);
  const health = await value("public.admin_storefront_health()");
  assert.equal(health.published, 2);
  assert.equal(health.visible, 1);
  assert.equal(health.missingImages, 1);
  const issues = key => value("public.admin_storefront_issues($1)", [key]);
  assert.equal((await issues("image")).total, health.missingImages);
  assert.equal((await issues("attributes")).total, health.missingFilters);
  assert.equal((await issues("sellable")).products[0].legacyId, "release-ecosoft");
  assert.equal((await issues("stock-no-price")).total, 0);
  assert.equal((await issues("price")).total, health.noPrice);
  assert.equal((await issues("stock")).total, health.unknownInventory);
  await assert.rejects(issues("unknown"), /Unknown quality filter/);
  const list = group => value("public.admin_crm_filtered_orders(null, $1)", [group]);
  assert.equal((await list("today")).total, 1);
  assert.equal((await value("public.admin_crm_export_filtered_orders(null, 'today')")).rows.length, 1);
  assert.equal((await list("working")).total, 0);
  assert.equal((await value("public.admin_notifications_status()")).telegramGroups, 0);
  await db.exec("reset role");
  for (const status of ["confirmed", "processing", "shipped", "completed"]) {
    await db.query("update public.crm_orders set status=$1 where number=$2", [status,placed.number]);
    assert.equal((await list("working")).total, status === "completed" ? 0 : 1);
    assert.equal((await value("public.admin_crm_export_filtered_orders(null,'working')")).total, (await list("working")).total);
  }
  assert.equal((await list("completed30")).total, 1);
  await db.exec("update public.crm_orders set created_at=now()-interval '31 days'");
  assert.equal((await list("completed30")).total, 0);
  assert.equal((await list("today")).total, 0);
  await db.exec("reset role");
  assert.equal(await value("(select payment_method from public.crm_orders where number=$1)",[placed.number]),"cash_on_pickup");
  await db.exec("update public.products set inventory_status='out_of_stock' where legacy_id='release-ecosoft'");
  await assert.rejects(order("release-ecosoft", "bank_transfer"), /недоступні/);

  // A reviewed subset must not open the entire category, even for a subsequent import.
  const installation = "pipe-installation-components";
  const skus = [
    "11055291008", "11055321008", "11055381008", "11056231008", "11380331001", "11380431001",
    "11380531001", "11380631001", "11380731001", "11380831001", "11380931001", "12052661001",
    "12289501002", "12391011001", "12403631001", "12403731001", "12403931001", "12404031001",
    "12407771001", "12572491002", "12584081002", "12587981002", "12611531001", "12686741001",
  ];
  const other = "rehau-unreviewed";
  const rehauIds = PUBLIC_PRODUCT_IDS.filter(id => id.startsWith("rehau-"));
  assert.equal(rehauIds.length, skus.length);
  assert.equal(await value("public._storefront_visible('rehau', $1)", [installation]), false);
  await db.query(`insert into public.categories (stable_id, slug, title, parent_id, level)
    select $1, $1, $1, internal_id, 2 from public.categories where stable_id = 'water-supply'
    on conflict (stable_id) do nothing`, [installation]);
  await db.query(`insert into public.products (legacy_id, sku, slug, title, short_title, model, brand_id,
      primary_category_id, amount, price_status, inventory_status, publication_status)
    select item.id, item.sku, item.id, 'Монтаж REHAU ' || item.sku, 'Монтаж', item.sku, b.internal_id,
      c.internal_id, 150, 'known', 'in_stock', 'published'
    from unnest($1::text[], $2::text[]) item(id,sku) cross join public.brands b cross join public.categories c
    where b.stable_id='rehau' and c.stable_id=$3`, [[...rehauIds, other], [...skus, "TEST-NEW"], installation]);
  await db.query(`select public._admin_refresh_catalog(array_agg(internal_id))
    from public.products where legacy_id = any($1::text[])`, [[...rehauIds, other]]);
  assert.equal(await value("(select count(*) from public.catalog_product_cards where category_id=$1)", [installation]), skus.length + 1);
  await db.exec("set role anon");
  const updated = await value("public.get_catalog_bootstrap()");
  assert.equal(updated.brandCounts.rehau, skus.length);
  assert.equal(updated.categoryCounts[installation], skus.length);
  const listing = await value("public.get_catalog_products(scope_category => $1, scope_brand => 'rehau')", [installation]);
  assert.deepEqual(listing.products.map(p => p.id).sort(), [...rehauIds].sort());
  assert.equal((await value("public.get_catalog_facets(scope_brand => 'rehau')")).categoryCounts[installation], skus.length);
  assert.equal(await value("public.get_catalog_product($1)", [other]), null);
  assert.equal(await value("public.get_catalog_product_by_slug($1)", [other]), null);
  await assert.rejects(order(other, "cash_on_pickup"), /недоступні/);
  assert.ok((await order(rehauIds[0], "cash_on_pickup")).number);
  await db.exec("reset role");

  // In each newly reviewed group, publish a sibling in the underlying catalogue
  // to catch accidental category-wide access in listings, details and checkout.
  const groups = [
    ["buderus", "heating-controllers", ["buderus-7738110073", "buderus-7738110125",
      "buderus-7736602036", "buderus-7736602047", "buderus-7738111127",
      "buderus-7738111128", "buderus-7747011956"]],
    ["focus", "pellet-hoppers-augers", ["focus-бпл0-4", "focus-бпл0-6", "focus-бпл1-0", "focus-бпл1-7",
      "focus-г2-бпл", "focus-рб", "focus-ш17-90"]],
    ["general-fittings", installation, ["general-fittings-ac0080h160000h"]],
    ["hunter", "irrigation-installation", ["hunter-flex-sg", "hunter-hsbe-050", "hunter-hsbe-075", "hunter-sj-706"]],
    ["hunter", "irrigation-tools", ["hunter-172000", "hunter-mptool"]],
    ["focus", "heating-sensors-modules", ["focus-econet"]]
  ];
  for (const [brand, category, ids] of REVIEWED_1C_GROUPS) {
    const group = groups.find(([b, c]) => b === brand && c === category);
    if (group) group[2].push(...ids);
    else groups.push([brand, category, ids]);
  }
  const approved = groups.flatMap(([, , ids]) => ids);
  assert.deepEqual([...PUBLIC_PRODUCT_IDS].sort(), [...rehauIds, ...approved].sort());
  // The two Hunter categories were introduced after the local seed.
  await db.exec(`insert into public.categories (stable_id, slug, title, parent_id, level)
    select leaf.id, leaf.id, leaf.id, parent.internal_id, parent.level + 1 from public.categories parent
    cross join (values ('irrigation-tools'), ('irrigation-installation')) leaf(id)
    where parent.stable_id = 'irrigation' on conflict (stable_id) do nothing`);
  const fixtures = groups.flatMap(([brand, category, ids]) =>
    [...ids, "unreviewed-" + brand + "-" + category].map(id => ({ brand, category, id })));
  // Exercise former category grants with published, in-stock records. Even if a
  // discontinued article or another manufacturer's kit is imported, it stays private.
  const excluded = [
    ["baxi", "baxi-eco-4s-24-i", "gas-boilers"],
    ["baxi", "baxi-luna-duo-tec-mp-1-110", "gas-boilers"],
    ["baxi", "baxi-alya-fs", "heat-pumps"],
    ["baxi", "baxi-5663810", "boiler-fans"],
    ["baxi", "baxi-8435500", "heating-sensors-modules"],
    ["baxi", "baxi-ck01-71-mt7-00-02", "flue-systems"],
    ["buderus", "buderus-7738110123", "heating-controllers"],
    ["buderus", "buderus-7738110139", "heating-controllers"],
    ["buderus", "buderus-logamatic-rc100", "heating-controllers"],
    ["buderus", "buderus-7747301952", "heating-controllers"],
    ["buderus", "buderus-7738113208", "flue-systems"],
    ["buderus", "buderus-roznimne-ziednannia", "branded-heating-accessories"],
    ["buderus", "buderus-7736900106", "gas-boilers"],
    ["buderus", "buderus-7716050064", "flue-systems"],
    ["buderus", "buderus-7736700103", "pump-groups"],
    ["buderus", "buderus-7747005524", "solar-thermal"],
    ["buderus", "buderus-7001702004", "heat-pumps"], // Bosch Compress
    ["buderus", "buderus-logamatic-rc310", "heating-controllers"],
    ["focus", "focus-кпл100-120-пг100s", "pellet-boilers"],
    ["focus", "focus-кгг200", "solid-fuel-boilers"],
    ["focus", "focus-пг100", "pellet-burners"],
    ["focus", "focus-parogenerator-700-kg-para-v-chas", "steam-generators"]
  ];
  for (const [brand, id, category] of excluded) fixtures.push({ brand, id, category });
  await db.query(`insert into public.products (legacy_id, sku, slug, title, short_title, model, brand_id,
      primary_category_id, amount, price_status, inventory_status, publication_status)
    select item.id, item.id, item.id, item.id, item.id, item.id, b.internal_id, c.internal_id,
      150, 'known', 'in_stock', 'published'
    from jsonb_to_recordset($1::jsonb) item(id text, brand text, category text)
    join public.brands b on b.stable_id = item.brand
    join public.categories c on c.stable_id = item.category`, [JSON.stringify(fixtures)]);
  const ids = fixtures.map(item => item.id);
  await db.query(`select public._admin_refresh_catalog(array_agg(internal_id))
    from public.products where legacy_id = any($1::text[])`, [ids]);
  assert.equal(await value("(select count(*) from public.catalog_product_cards where legacy_id = any($1::text[]))", [ids]), ids.length);
  await db.exec("set role anon");
  const released = await value("public.get_catalog_bootstrap()");
  assert.equal(released.totalProducts, updated.totalProducts + approved.length);
  for (const [brand, count] of [["baxi", 97], ["buderus", 163], ["focus", 39]]) {
    assert.equal(released.brandCounts[brand], count);
    const listed = [];
    for (let offset = 0; offset < count; offset += 96) {
      const page = await value("public.get_catalog_products(scope_brand => $1, page_size => 96, page_number => $2)", [brand, 1 + offset / 96]);
      assert.equal(page.products.length, Math.min(96, count - offset));
      assert.equal(page.hasMore, offset + 96 < count);
      listed.push(...page.products.map(p => p.id));
    }
    assert.deepEqual(listed.sort(), PUBLIC_PRODUCT_IDS.filter(id => id.startsWith(brand + "-")).sort());
  }
  for (const [, id] of excluded) {
    assert.equal(await value("public.get_catalog_product($1)", [id]), null, id);
    assert.equal(await value("public.get_catalog_product_by_slug($1)", [id]), null, id);
    await assert.rejects(order(id, "cash_on_pickup"), /недоступні/, id);
  }
  for (const [brand, category, expected] of groups) {
    const page = await value("public.get_catalog_products(scope_brand => $1, scope_category => $2, page_size => 96)", [brand, category]);
    assert.deepEqual(page.products.map(p => p.id).sort(), [...expected].sort(), category);
    const sibling = "unreviewed-" + brand + "-" + category;
    assert.equal(await value("public.get_catalog_product_by_slug($1)", [sibling]), null);
    await assert.rejects(order(sibling, "cash_on_pickup"), /недоступні/);
  }
  assert.equal((await value("public.get_catalog_product_by_slug('focus-econet')")).product.id, "focus-econet");
  for (let i = 0; i < approved.length; i += 25) {
    const reviewedOrder = await value("public.crm_submit_order($1)", [{
      name: "Тест", phone: String(501122300 + i).padStart(10, "0"),
      items: approved.slice(i, i + 25).map(id => ({ id, quantity: 1 })),
      delivery: "pickup", paymentMethod: "cash_on_pickup"
    }]);
    assert.ok(reviewedOrder.number);
  }
  await db.exec("reset role");
  console.log("storefront-release passed");
}
