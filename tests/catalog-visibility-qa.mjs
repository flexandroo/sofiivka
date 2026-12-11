import assert from "node:assert/strict";
import { LocalCatalogDataSource } from "../catalog/local-data-source.mjs";
import { PublicVisibilityCatalogDataSource } from "../catalog/public-visibility-data-source.mjs";
import { PUBLIC_PRODUCT_IDS } from "../catalog/public-product-ids.mjs";

const product = (id, overrides = {}) => ({
  id,
  slug: id.toLowerCase(),
  sku: id,
  title: `Товар ${id}`,
  brandId: "brand",
  primaryCategoryId: "child",
  publicationStatus: "published",
  pricing: { amount: 1000, currency: "UAH", priceStatus: "known" },
  inventory: { status: "in_stock" },
  images: [],
  collections: ["homepage-products"],
  normalizedAttributes: {},
  ...overrides
});

const snapshot = Object.freeze({
  version: "test-v1",
  products: Object.freeze([product("P-1"), product("P-2", { title: "Насос прихований" })]),
  categories: Object.freeze([
    { id: "root", parentId: null, slug: "root", title: "Корінь", status: "active", visibility: "catalog" },
    { id: "child", parentId: "root", slug: "child", title: "Розділ", status: "active", visibility: "catalog" }
  ]),
  brands: Object.freeze([{ id: "brand", name: "Бренд", visibility: "catalog" }]),
  attributeDefinitions: Object.freeze({})
});

const source = () => new LocalCatalogDataSource({ snapshotProvider: () => snapshot, publicOnly: true });
const hidden = new PublicVisibilityCatalogDataSource({ source: source(), productIds: PUBLIC_PRODUCT_IDS });

assert.deepEqual(PUBLIC_PRODUCT_IDS, [], "the production allowlist starts empty");
assert.equal((await hidden.loadBootstrap()).totalProducts, 0);
assert.deepEqual((await hidden.loadBootstrap()).categoryCounts, {});
assert.equal((await hidden.listProducts()).total, 0);
assert.equal((await hidden.loadFacets()).total, 0);
assert.equal(await hidden.getProductById("P-1"), null);
assert.equal(await hidden.getProductBySlug("p-1"), null);
assert.equal((await hidden.getProductsByIds(["P-1", "P-2"])).total, 0);
assert.equal((await hidden.search("насос")).totalProducts, 0);
assert.equal((await hidden.getCollection("homepage-products")).products.length, 0);
assert.equal((await hidden.loadCatalogSnapshot()).products.length, 0);

const opened = new PublicVisibilityCatalogDataSource({ source: source(), productIds: ["P-1"] });
const bootstrap = await opened.loadBootstrap();
assert.equal(bootstrap.totalProducts, 1);
assert.equal(bootstrap.categoryCounts.child, 1);
assert.equal(bootstrap.categoryCounts.root, 1);
assert.equal(bootstrap.brandCounts.brand, 1);
assert.deepEqual((await opened.listProducts()).products.map(item => item.id), ["P-1"]);
assert.equal((await opened.getProductBySlug("p-1")).product.id, "P-1");
assert.equal(await opened.getProductBySlug("p-2"), null);
assert.deepEqual((await opened.getProductsByIds(["P-2", "P-1"])).products.map(item => item.id), ["P-1"]);
assert.equal((await opened.getCollection("homepage-products")).products.length, 1);

console.log(JSON.stringify({ status: "ok", suite: "catalog-visibility-qa", visibleProducts: PUBLIC_PRODUCT_IDS.length }));

