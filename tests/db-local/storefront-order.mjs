// node tests/db-local/harness.mjs storefront-order.mjs
import assert from "node:assert/strict";
import { LocalCatalogDataSource } from "../../catalog/local-data-source.mjs";
import { PublicVisibilityCatalogDataSource } from "../../catalog/public-visibility-data-source.mjs";
import { SupabaseCatalogDataSource } from "../../catalog/supabase-data-source.mjs";

const item = (id, brandId, primaryCategoryId, attributes, amount = null, title = id) => ({
  id, title, brandId, primaryCategoryId, normalizedAttributes: attributes,
  pricing: { amount, priceStatus: amount ? "known" : "on_request" },
  inventory: { status: "in_stock" }, publicationStatus: "published"
});
const products = [
  item("tank", "feniks", "heat-accumulators", {}, 40),
  item("burner-high", "feniks", "pellet-burners", {}, 15, "Пальник 100 кВт"),
  item("burner-low", "feniks", "pellet-burners", {}, 16, "Пальник 20 кВт"),
  item("bundle", "feniks", "pellet-boilers", { heatOutputKw: 12 }, 30),
  item("high", "feniks", "solid-fuel-boilers", { heatOutputKw: 100 }, 50),
  item("premium", "feniks", "solid-fuel-boilers", { heatOutputKw: 20 }, 70),
  item("basic", "feniks", "solid-fuel-boilers", { heatOutputKw: 20 }, 60),
  item("low", "feniks", "solid-fuel-boilers", { heatOutputKw: 10 }),
  item("industrial", "baxi", "gas-boilers", { productType: "Промисловий газовий котел", heatOutputKw: 33.8 }),
  item("no-power", "baxi", "gas-boilers", {}, null, "Газовий котел 1.01"),
  item("compact", "baxi", "gas-boilers", { type: "Конденсаційний", heatOutputKw: 20.6 }),
  item("compact-low", "baxi", "gas-boilers", { type: "Конденсаційний", heatOutputKw: 19.4 }),
  item("conventional", "baxi", "gas-boilers", { type: "Традиційний, відкрита камера", heatOutputKw: 24 })
];

export async function run(db) {
  await db.query(`insert into public.catalog_snapshot_releases
      (snapshot_version, contract_version, categories, brands, attribute_definitions, product_count, public_product_count, product_id_hash, ready)
    values ('ordering', 'test', '[]', '[]', '{}', $1, $1, repeat('0', 64), true)`, [products.length]);
  await db.exec(`insert into public.catalog_snapshot_pointer (singleton, snapshot_version) values (true, 'ordering');
    insert into public.catalog_admin_cache_revision (singleton, base_snapshot_version) values (true, 'ordering')
      on conflict (singleton) do update set base_snapshot_version = 'ordering', revision = 0`);
  for (const [index, product] of products.entries()) {
    const { id, brandId, primaryCategoryId, pricing, normalizedAttributes } = product;
    await db.query(`insert into public.products (legacy_id, sku, slug, title, short_title, model, brand_id, primary_category_id,
        amount, price_status, inventory_status, publication_status)
      select $1, $1, $1, $1, $1, $1, b.internal_id, c.internal_id, $4, $5, 'in_stock', 'published'
      from public.brands b cross join public.categories c where b.stable_id = $2 and c.stable_id = $3`,
      [id, brandId, primaryCategoryId, pricing.amount, pricing.priceStatus]);
    await db.query("insert into public.catalog_product_snapshots (snapshot_version, legacy_id, sort_order, payload) values ('ordering',$1,$2,$3)",
      [id, index, product]);
    await db.query(`insert into public.catalog_product_cards (snapshot_version, legacy_id, sort_order, brand_id, category_id,
        amount, price_status, inventory_status, normalized_attributes, search_text, card)
      values ('ordering', $1, $2, $3, $4, $5, $6, 'in_stock', $7, $1, $8)`,
      [id, index, brandId, primaryCategoryId, pricing.amount, pricing.priceStatus, normalizedAttributes, product]);
  }

  await db.exec("set role anon");
  const remote = new SupabaseCatalogDataSource({ client: {
    async rpc(name, params) {
      assert.equal(name, "get_catalog_products");
      const args = Object.keys(params).map((key, i) => key + " => $" + (i + 1));
      return (await db.query(`select public.get_catalog_products(${args.join(",")}) as data`, Object.values(params))).rows[0];
    }
  } });
  const snapshot = { version: "ordering", products, attributeDefinitions: {}, brands: [],
    categories: ["solid-fuel-boilers", "gas-boilers", "pellet-boilers", "pellet-burners"].map(id => ({ id, parentId: "heat-generation" })) };
  const fallback = new PublicVisibilityCatalogDataSource({
    source: new LocalCatalogDataSource({ snapshotProvider: () => snapshot }), brandIds: ["feniks", "baxi"]
  });
  for (const source of [remote, fallback]) {
    const ids = async query => (await source.listProducts(query)).products.map(p => p.id);
    const feniks = { brandIds: ["feniks"] };
    const ordered = ["low", "basic", "premium", "high", "bundle", "burner-low", "burner-high", "tank"];
    assert.deepEqual(await ids({ scopeBrand: "feniks" }), ordered);
    assert.deepEqual(await ids({ ...feniks, scopeCategory: "heat-generation" }), ordered.slice(0, -1));
    assert.deepEqual(await ids({ scopeCategory: "solid-fuel-boilers" }), ordered.slice(0, 4));
    assert.deepEqual(await ids({ categoryIds: ["pellet-boilers", "solid-fuel-boilers"] }), ordered.slice(0, 5));
    assert.deepEqual(await ids({ ...feniks, technicalFilters: { heatOutputKw: ["20"] } }), ["basic", "premium"]);
    assert.deepEqual(await ids({ ...feniks, minPrice: 45 }), ["basic", "premium", "high"]);
    assert.deepEqual(await ids({ ...feniks, sort: "price-asc" }), ["burner-high", "burner-low", "bundle", "tank", "high", "basic", "premium", "low"]);
    assert.deepEqual(await ids({ ...feniks, sort: "price-desc" }), ["premium", "basic", "high", "tank", "bundle", "burner-low", "burner-high", "low"]);
    assert.deepEqual(await ids({ ...feniks, productIds: ["high", "low"] }), ["high", "low"]);
    for (const page of [1, 2, 3]) {
      const result = await source.listProducts({ ...feniks, page, pageSize: 3 });
      assert.equal(result.total, ordered.length);
      assert.equal(result.hasMore, page < 3);
      assert.deepEqual(result.products.map(p => p.id), ordered.slice((page - 1) * 3, page * 3));
    }
    const baxi = ["conventional", "compact-low", "compact", "no-power", "industrial"];
    assert.deepEqual(await ids({ scopeBrand: "baxi" }), baxi);
    assert.deepEqual(await ids({ scopeCategory: "gas-boilers" }), baxi);
    assert.equal((await ids({}))[0], "tank", "unfiltered catalogue retains its order");
  }
  await db.exec("reset role");
  console.log("storefront-order passed");
}
