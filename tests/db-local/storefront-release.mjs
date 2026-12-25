import assert from "node:assert/strict";
import { PUBLIC_PRODUCT_IDS, PUBLIC_BRAND_IDS, PUBLIC_BRAND_CATEGORY_SCOPES } from "../../catalog/public-product-ids.mjs";

export async function run(db) {
  const value = async (sql, args = []) => (await db.query("select " + sql + " as r", args)).rows[0].r;
  const scopes = PUBLIC_BRAND_CATEGORY_SCOPES.map(({ brandId, categoryIds }) => [brandId, categoryIds]);
  for (const [brand, categories] of scopes) {
    for (const category of categories) assert.equal(await value("public._storefront_visible($1,$2)", [brand, category]), true);
    assert.equal(await value("public._storefront_visible($1, 'unlisted')", [brand]), false);
  }
  for (const brand of PUBLIC_BRAND_IDS) assert.equal(await value("public._storefront_visible($1, 'any')", [brand]), true);
  assert.equal(await value("public._storefront_visible('unlisted', 'any')"), false);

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
  assert.equal(PUBLIC_PRODUCT_IDS.length, skus.length);
  assert.equal(await value("public._storefront_visible('rehau', $1)", [installation]), false);
  await db.query(`insert into public.categories (stable_id, slug, title, parent_id, level)
    select $1, $1, $1, internal_id, 2 from public.categories where stable_id = 'water-supply'
    on conflict (stable_id) do nothing`, [installation]);
  await db.query(`insert into public.products (legacy_id, sku, slug, title, short_title, model, brand_id,
      primary_category_id, amount, price_status, inventory_status, publication_status)
    select item.id, item.sku, item.id, 'Монтаж REHAU ' || item.sku, 'Монтаж', item.sku, b.internal_id,
      c.internal_id, 150, 'known', 'in_stock', 'published'
    from unnest($1::text[], $2::text[]) item(id,sku) cross join public.brands b cross join public.categories c
    where b.stable_id='rehau' and c.stable_id=$3`, [[...PUBLIC_PRODUCT_IDS, other], [...skus, "TEST-NEW"], installation]);
  await db.query(`select public._admin_refresh_catalog(array_agg(internal_id))
    from public.products where legacy_id = any($1::text[])`, [[...PUBLIC_PRODUCT_IDS, other]]);
  assert.equal(await value("(select count(*) from public.catalog_product_cards where category_id=$1)", [installation]), skus.length + 1);
  await db.exec("set role anon");
  const updated = await value("public.get_catalog_bootstrap()");
  assert.equal(updated.brandCounts.rehau, skus.length);
  assert.equal(updated.categoryCounts[installation], skus.length);
  const listing = await value("public.get_catalog_products(scope_category => $1, scope_brand => 'rehau')", [installation]);
  assert.deepEqual(listing.products.map(p => p.id).sort(), [...PUBLIC_PRODUCT_IDS].sort());
  assert.equal((await value("public.get_catalog_facets(scope_brand => 'rehau')")).categoryCounts[installation], skus.length);
  assert.equal(await value("public.get_catalog_product($1)", [other]), null);
  assert.equal(await value("public.get_catalog_product_by_slug($1)", [other]), null);
  await assert.rejects(order(other, "cash_on_pickup"), /недоступні/);
  assert.ok((await order(PUBLIC_PRODUCT_IDS[0], "cash_on_pickup")).number);
  await db.exec("reset role");
  console.log("storefront-release passed");
}
