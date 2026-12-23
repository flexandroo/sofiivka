// Run through harness.mjs with the real storefront visibility rules enabled.
import assert from "node:assert/strict";
import { resolvePage } from "../../api/seo-page.mjs";
import { PUBLIC_BRAND_CATEGORY_SCOPES } from "../../catalog/public-product-ids.mjs";
import { LocalCatalogDataSource } from "../../catalog/local-data-source.mjs";
import { PublicVisibilityCatalogDataSource } from "../../catalog/public-visibility-data-source.mjs";

const rows = [
  ["unit", "distribution-manifolds", "Колекторний вузол REHAU RAUTHERM Unit UP 110 Easyflow"],
  ["geo", "geothermal-systems", "Зонд REHAU RAUGEO"],
  ["assembly", "distribution-manifolds", "Колекторний вузол REHAU в зборі"],
  ["valve", "distribution-manifolds", "Балансувальний клапан REHAU RAUTHERM Unit UP 110 Easyflow"],
  ["kit", "distribution-manifolds", "Колекторний вузол REHAU RAUTHERM SPEED HKV-D комплект розширення"],
  ["hlv", "distribution-manifolds", "Розподільчий колектор REHAU опалення HLV 10"],
  ["other", "shutoff-valves", "Кран REHAU"],
  ["joint", "district-heating-components", "Муфта REHAU"],
  ["district", "district-heating-pipes", "Труба REHAU INSULPEX"],
  ["cabinet", "manifold-cabinets", "Шафа REHAU"],
  ["floor", "underfloor-heating", "Тепла підлога REHAU"],
  ["fitting", "pipe-fittings", "Фітинг REHAU"],
  ["unknown", "water-heating-pipes", "Труба REHAU"],
  ["pipe-110", "water-heating-pipes", "Труба REHAU 110", 110],
  ["pipe-25", "water-heating-pipes", "Труба REHAU 25", 25],
  ["pipe-16", "water-heating-pipes", "Труба REHAU 16,2", 16.2]
];
const expected = ["pipe-16", "pipe-25", "pipe-110", "unknown", "fitting", "hlv", "floor", "valve", "kit", "cabinet", "district", "joint", "other"];
const ids = result => result.products.map(product => product.id);

export async function run(db) {
  const value = async (sql, args = []) => (await db.query("select " + sql + " as r", args)).rows[0].r;
  for (const [brand, category] of [
    ["baxi", "air-conditioners"], ["focus", "misting-systems"], ["rehau", "ventilation-components"],
    ["rehau", "ventilation-ducts"], ["rehau", "geothermal-systems"], ["tech", "smart-home-hubs"],
    ["tech", "smart-sensors"], ["tech", "smart-shutters"], ["tech", "smart-lighting"],
    ["tech", "smart-relays"], ["tech", "smart-climate"]
  ]) assert.equal(await value("public._storefront_visible($1,$2)", [brand, category]), false, category);

  // The original database seed predates several of the live REHAU categories.
  const categories = [...new Set(rows.map(row => row[1]))];
  await db.query(`insert into public.categories (stable_id, slug, title, parent_id, level)
    select id, id, id, (select internal_id from public.categories where level=2 order by stable_id limit 1), 3
    from unnest($1::text[]) as id on conflict (stable_id) do nothing`, [categories]);
  for (const [index, [id, category, title]] of rows.entries()) {
    await db.query(`insert into public.products (legacy_id, sku, slug, title, short_title, model, brand_id,
        primary_category_id, amount, price_status, inventory_status, publication_status)
      select $1, $1, $1, $2, $2, $1, b.internal_id, c.internal_id, $3, 'known', 'in_stock', 'published'
      from public.brands b cross join public.categories c where b.stable_id='rehau' and c.stable_id=$4`,
      [id, title, index + 1, category]);
  }
  await db.exec(`insert into public.product_series (stable_id, slug, name, brand_id)
      select 'rehau-raugeo', 'rehau-raugeo', 'RAUGEO', internal_id from public.brands where stable_id='rehau';
    update public.products set series_id=(select internal_id from public.product_series where stable_id='rehau-raugeo') where legacy_id='geo';
    insert into public.catalog_snapshot_releases
      (snapshot_version, contract_version, categories, brands, attribute_definitions, product_count, public_product_count, product_id_hash, ready)
    values ('rehau', 'test', '[]', '[{"id":"rehau","name":"REHAU"}]', '{}', ${rows.length}, ${rows.length}, repeat('0',64), true);
    insert into public.catalog_snapshot_pointer (singleton, snapshot_version) values (true, 'rehau');
    insert into public.catalog_admin_cache_revision (singleton, base_snapshot_version) values (true, 'rehau');
    select public._admin_refresh_catalog(array_agg(internal_id order by amount)) from public.products;
    insert into public.product_collections (stable_id, slug, title, collection_type) values ('pipes','pipes','Труби','manual');
    insert into public.product_collection_items (collection_id, product_id)
      select c.internal_id, p.internal_id from public.product_collections c cross join public.products p where c.stable_id='pipes';`);
  for (const [id, , , diameter] of rows) {
    if (diameter) await db.query(`update public.catalog_product_cards set normalized_attributes = jsonb_build_object('pipeDiameterMm', $2::numeric),
      card = jsonb_set(card, '{normalizedAttributes}', jsonb_build_object('pipeDiameterMm', $2::numeric)) where legacy_id=$1`, [id, diameter]);
  }
  const products = (await db.query("select card from public.catalog_product_cards order by sort_order")).rows.map(row => row.card);
  assert.equal(products.length, rows.length, "original products retained");
  await db.query("update public.catalog_snapshot_releases set products=$1::jsonb where snapshot_version='rehau'", [JSON.stringify(products)]);
  await db.exec("set role anon");
  const boot = await value("public.get_catalog_bootstrap()");
  assert.equal(boot.brandCounts.rehau, expected.length);
  assert.equal(boot.categoryCounts["geothermal-systems"], 0);
  assert.equal(boot.categoryCounts["distribution-manifolds"], 3);
  assert.equal(boot.collections.find(c => c.id === "pipes").count, expected.length);
  const list = args => value(`public.get_catalog_products(${args})`);
  assert.deepEqual(ids(await list("scope_brand => 'rehau'")), expected);
  assert.deepEqual(ids(await list("brand_ids => array['rehau'], page_number => 2, page_size => 3")), expected.slice(3, 6));
  assert.equal(ids(await list("scope_brand => 'rehau', sort_mode => 'price-asc'"))[0], "valve");
  assert.deepEqual(ids(await list("product_ids => array['valve','unit','geo','pipe-16']")), ["valve", "pipe-16"]);
  assert.equal((await value("public.get_catalog_facets(scope_brand => 'rehau')")).total, expected.length);
  assert.deepEqual((await value("public.search_catalog('raugeo')")).series, []);
  for (const sql of ["public.search_catalog('rehau',48,6,6,6)", "public.get_catalog_collection('pipes')", "public.get_catalog_snapshot()"]) {
    assert.deepEqual(ids(await value(sql)).sort(), [...expected].sort(), sql);
  }
  for (const id of ["geo", "unit", "assembly"]) {
    assert.equal(await value("public.get_catalog_product($1)", [id]), null);
    assert.equal(await value("public.get_catalog_product_by_slug($1)", [id]), null);
    await assert.rejects(value("public.crm_submit_order($1)", [{
      name: "Тест", phone: "0501122334", items: [{ id, quantity: 1 }], delivery: "pickup", paymentMethod: "cash_on_pickup"
    }]), /недоступні/);
  }
  assert.ok((await value("public.get_catalog_product('valve')")).relatedProducts.every(product => expected.includes(product.id)));
  await assert.rejects(value("public._catalog_rehau_rank('water-heating-pipes', '{}')"), /permission denied/);

  // Exercise the fallback used while the database and release scope differ.
  const brandCategoryScopes = PUBLIC_BRAND_CATEGORY_SCOPES.filter(scope => scope.brandId === "rehau");
  const snapshot = { ...boot, products, categories: categories.map(id => ({ id, title: id, slug: id, status: "active" })) };
  const source = new LocalCatalogDataSource({ snapshotProvider: () => snapshot });
  const visible = new PublicVisibilityCatalogDataSource({ source, brandCategoryScopes });
  assert.deepEqual(ids(await visible.listProducts({ scopeBrand: "rehau" })), expected);
  assert.deepEqual(ids(await visible.search("rehau", { productLimit: 48 })).sort(), [...expected].sort());
  assert.equal(await visible.getProductById("unit"), null);
  const rpc = async name => name === "get_catalog_bootstrap" ? snapshot : { product: products[0] };
  assert.deepEqual(await resolvePage({ kind: "product", slug: "unit", rpc, allowedBrandCategoryScopes: brandCategoryScopes }), { missing: true });
  console.log("rehau-release passed");
}
