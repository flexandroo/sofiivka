import assert from "node:assert/strict";
import { LocalCatalogDataSource } from "../catalog/local-data-source.mjs";
import { PublicVisibilityCatalogDataSource } from "../catalog/public-visibility-data-source.mjs";
import { PUBLIC_BRAND_CATEGORY_SCOPES, PUBLIC_BRAND_IDS, PUBLIC_PRODUCT_IDS, REVIEWED_1C_GROUPS } from "../catalog/public-product-ids.mjs";

// Once the database enforces this exact selection, not even the first page should
// enumerate the catalogue. A different policy must never take the fast path.
const scopedBootstrap = { storefrontScope: [[], ["ecosoft"], [["altep", ["boilers"]]]], totalProducts: 2 };
const scoped = new PublicVisibilityCatalogDataSource({
  source: { loadBootstrap: async () => scopedBootstrap, listProducts: () => assert.fail("full scan") },
  brandIds: ["ecosoft"], brandCategoryScopes: [{ brandId: "altep", categoryIds: ["boilers"] }]
});
assert.equal(await scoped.loadBootstrap(), scopedBootstrap);
assert.equal(scoped.matchesStorefront({ storefrontScope: [[], ["ecosoft"], []] }), false);
assert.equal(scoped.matchesStorefront({}), false);

const product = (id, overrides = {}) => ({
  id,
  slug: id.toLowerCase(),
  sku: id,
  title: `Товар ${id}`,
  brandId: "ecosoft",
  primaryCategoryId: "child",
  publicationStatus: "published",
  pricing: { amount: 1000, currency: "UAH", priceStatus: "known" },
  inventory: { status: "in_stock" },
  images: [],
  collections: ["homepage-products"],
  normalizedAttributes: { flow: id === "P-1" ? 8 : 13 },
  ...overrides
});

const snapshot = Object.freeze({
  version: "test-v1",
  products: Object.freeze([
    product("P-1"),
    product("P-2", { title: "Котел Termojet", brandId: "termojet" }),
    product("P-3", { title: "Насос прихований", brandId: "other" }),
    product("P-4", { title: "Котел Altep", brandId: "altep", primaryCategoryId: "boilers" }),
    product("P-5", { title: "Вентилятор Altep", brandId: "altep", primaryCategoryId: "components" })
  ]),
  categories: Object.freeze([
    { id: "root", parentId: null, slug: "root", title: "Корінь", status: "active", visibility: "catalog" },
    { id: "child", parentId: "root", slug: "child", title: "Розділ", status: "active", visibility: "catalog", facetIds: ["flow"] },
    { id: "boilers", parentId: "root", slug: "boilers", title: "Котли", status: "active", visibility: "catalog" },
    { id: "components", parentId: "root", slug: "components", title: "Комплектуючі", status: "active", visibility: "catalog" }
  ]),
  brands: Object.freeze([
    { id: "ecosoft", name: "Ecosoft", visibility: "catalog" },
    { id: "termojet", name: "Termojet", visibility: "catalog" },
    { id: "altep", name: "Altep", visibility: "catalog" },
    { id: "other", name: "Інший", visibility: "catalog" }
  ]),
  attributeDefinitions: Object.freeze({ flow: { id: "flow", label: "Витрата", type: "number", filterable: true, rank: 1 } })
});

const source = () => new LocalCatalogDataSource({ snapshotProvider: () => snapshot, publicOnly: true });
const hidden = new PublicVisibilityCatalogDataSource({ source: source(), productIds: [], brandIds: [] });

const calls = [];
const many = new PublicVisibilityCatalogDataSource({
  productIds: Array.from({ length: 195 }, (_, i) => "ID-" + i),
  source: {
    loadBootstrap: async () => snapshot,
    getProductsByIds: async ids => {
      calls.push(ids.length);
      return { products: ids.map(id => product(id)) };
    }
  }
});
assert.equal((await many.loadBootstrap()).totalProducts, 195);
assert.deepEqual(calls, [96, 96, 3]);
assert.deepEqual((await many.listProducts({ productIds: ["ID-194"] })).products.map(p => p.id), ["ID-194"]);

const rehauIds = PUBLIC_PRODUCT_IDS.filter(id => id.startsWith("rehau-"));
const buderusIds = PUBLIC_PRODUCT_IDS.filter(id => id.startsWith("buderus-"));
assert.equal(buderusIds.length, 163);
assert.equal(PUBLIC_PRODUCT_IDS.filter(id => id.startsWith("focus-")).length, 39);
assert.equal(PUBLIC_PRODUCT_IDS.length, 334);
assert.equal(new Set(PUBLIC_PRODUCT_IDS).size, PUBLIC_PRODUCT_IDS.length);
assert.equal(rehauIds.length, 24);
assert.ok(rehauIds.every(id => /^rehau-[a-z0-9]+$/.test(id)));
assert.deepEqual(PUBLIC_BRAND_IDS, ["ecosoft", "termojet"], "only the selected brands are public");
assert.deepEqual(PUBLIC_BRAND_CATEGORY_SCOPES.map(scope => scope.brandId), ["altep", "feniks", "general-fittings", "grundfos", "hunter", "oxi", "rehau", "tech", "tekk", "tervix", "tweetop", "valrom", "wilo", "alfa-che", "bonomi", "hakan-plastik", "htk-technology", "profactor", "raftec", "rifeng", "sanha"]);
const reviewedIds = (brand, category) => REVIEWED_1C_GROUPS
  .filter(([brandId, categoryId]) => brandId === brand && categoryId === category)
  .flatMap(([, , ids]) => ids);
assert.equal(PUBLIC_PRODUCT_IDS.filter(id => id.startsWith("baxi-")).length, 97);
assert.equal(reviewedIds("baxi", "gas-boilers").length, 22);
assert.equal(reviewedIds("baxi", "flue-systems").length, 54);
assert.equal(reviewedIds("buderus", "gas-boilers").length, 27);
assert.equal(reviewedIds("buderus", "flue-systems").length, 44);
assert.equal(reviewedIds("buderus", "solar-thermal").length, 17);
assert.equal(reviewedIds("focus", "pellet-boilers").length, 21);
assert.equal(reviewedIds("focus", "solid-fuel-boilers").length, 8);
assert.deepEqual(reviewedIds("focus", "pellet-burners"), ["focus-пг90"]);
assert.deepEqual(reviewedIds("focus", "branded-heating-accessories"), ["focus-komplekt-pidkliuchennia-4"]);
const publicCategoriesByBrand = new Map(PUBLIC_BRAND_CATEGORY_SCOPES.map(scope => [scope.brandId, scope.categoryIds]));
for (const [brandId, required] of Object.entries({
  "general-fittings": ["pipe-fittings", "shutoff-valves"],
  hunter: ["irrigation-controllers", "irrigation-rotors", "irrigation-drip"],
  oxi: ["pellet-burners"],
  rehau: ["water-heating-pipes", "pipe-fittings", "underfloor-heating", "district-heating-pipes"],
  tech: ["heating-controllers", "room-thermostats"],
  tekk: ["borehole-pumps", "pressure-boosting", "system-circulation-pumps"],
  tervix: ["leak-protection"],
  tweetop: ["water-heating-pipes", "pipe-fittings"],
  valrom: ["external-sewer-pipes", "sewage-lifting-units", "wastewater-treatment", "pipe-fittings", "water-heating-pipes"],
  "alfa-che": ["pipe-fittings", "water-heating-pipes"],
  "bonomi": ["shutoff-valves"],
  "hakan-plastik": ["distribution-manifolds", "pipe-fittings", "pipe-installation-components", "shutoff-valves", "water-heating-pipes"],
  "htk-technology": ["pipe-fittings"],
  "profactor": ["mechanical-treatment", "pipe-fittings", "shutoff-valves"],
  "raftec": ["distribution-manifolds", "heating-valves", "mainline-filters-housings", "mechanical-treatment", "shutoff-valves"],
  "rifeng": ["pipe-fittings", "pipe-installation-tools", "water-heating-pipes"],
  "sanha": ["pipe-fittings"],
})) {
  assert.ok(required.every(categoryId => publicCategoriesByBrand.get(brandId)?.includes(categoryId)), `${brandId} exposes its main product groups`);
}
for (const [brandId, excluded] of Object.entries({
  "htk-technology": ["pipe-installation-tools"],
  rifeng: ["shutoff-valves"],
  sanha: ["shutoff-valves"],
  bonomi: ["pipe-fittings"],
  "general-fittings": ["pipe-installation-components"],
  hunter: ["irrigation-tools", "irrigation-installation"],
  rehau: ["pipe-installation-components", "sewer-installation-components", "geothermal-systems", "ventilation-ducts", "ventilation-components"],
  tech: ["smart-accessories", "smart-sensors", "smart-shutters", "smart-climate", "smart-lighting", "smart-relays", "smart-home-hubs"],
  tekk: ["pump-accessories"],
  tweetop: ["pipe-installation-tools", "pipe-installation-components", "underfloor-heating"],
  valrom: ["sewer-installation-components"]
})) {
  assert.ok(excluded.every(categoryId => !publicCategoriesByBrand.get(brandId)?.includes(categoryId)), `${brandId} keeps accessories and installation products private`);
}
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
assert.equal(bootstrap.brandCounts.ecosoft, 1);
assert.deepEqual((await opened.listProducts()).products.map(item => item.id), ["P-1"]);
assert.equal((await opened.getProductBySlug("p-1")).product.id, "P-1");
assert.equal(await opened.getProductBySlug("p-2"), null);
assert.deepEqual((await opened.getProductsByIds(["P-2", "P-1"])).products.map(item => item.id), ["P-1"]);
assert.equal((await opened.getCollection("homepage-products")).products.length, 1);

const brandsOpened = new PublicVisibilityCatalogDataSource({ source: source(), productIds: PUBLIC_PRODUCT_IDS, brandIds: PUBLIC_BRAND_IDS });
const brandBootstrap = await brandsOpened.loadBootstrap();
assert.equal(brandBootstrap.totalProducts, 2);
assert.deepEqual(brandBootstrap.brandCounts, { ecosoft: 1, termojet: 1 });
assert.deepEqual((await brandsOpened.listProducts()).products.map(item => item.id), ["P-1", "P-2"]);
assert.deepEqual((await brandsOpened.listProducts({ brandIds: ["termojet"] })).products.map(item => item.id), ["P-2"]);
assert.equal((await brandsOpened.getProductBySlug("p-2")).product.brandId, "termojet");
assert.equal(await brandsOpened.getProductBySlug("p-3"), null);
assert.equal((await brandsOpened.search("Termojet")).totalProducts, 1);
assert.deepEqual((await brandsOpened.loadCatalogSnapshot()).products.map(item => item.id), ["P-1", "P-2"]);
const brandFacets = await brandsOpened.loadFacets();
assert.deepEqual(brandFacets.technicalCounts.flow, { 8: 1, 13: 1 });
assert.deepEqual(brandFacets.technicalRanges.flow, { min: 8, max: 13 });

const categoriesOpened = new PublicVisibilityCatalogDataSource({
  source: source(),
  productIds: [],
  brandIds: [],
  brandCategoryScopes: [{ brandId: "altep", categoryIds: ["boilers"] }]
});
assert.deepEqual((await categoriesOpened.listProducts()).products.map(item => item.id), ["P-4"]);
assert.equal((await categoriesOpened.getProductBySlug("p-4")).product.id, "P-4");
assert.equal(await categoriesOpened.getProductBySlug("p-5"), null, "unreviewed accessories stay hidden");
assert.deepEqual((await categoriesOpened.loadBootstrap()).brandCounts, { altep: 1 });

// Mixed visibility during a rollout must still exclude other products of the same brand and category.
const installation = "pipe-installation-components";
const baxiApproved = [
  ["baxi-luna-classic-24", "gas-boilers"],
  ["baxi-luna-duo-tec-mp-1-50", "gas-boilers"],
  ["baxi-khg714059513", "flue-systems"],
  ["baxi-710487302", "heating-sensors-modules"]
];
const baxiExcluded = [
  ["baxi-eco-4s-24-i", "gas-boilers"],
  ["baxi-luna-duo-tec-mp-1-110", "gas-boilers"],
  ["baxi-ck01-71-mt7-00-02", "flue-systems"],
  ["baxi-8435500", "heating-sensors-modules"],
  ["baxi-alya-fs", "heat-pumps"]
];
const buderusApproved = [
  ["buderus-7736902865", "gas-boilers"],
  ["buderus-7738113110", "flue-systems"],
  ["buderus-7736601159", "pump-groups"],
  ["buderus-8718584072", "branded-heating-accessories"],
  ["buderus-2201701001", "solar-thermal"],
  ["buderus-7738110125", "heating-controllers"],
  ["buderus-7747011956", "heating-controllers"]
];
const buderusExcluded = [
  ["buderus-7738110123", "heating-controllers"],
  ["buderus-7738110139", "heating-controllers"],
  ["buderus-logamatic-rc100", "heating-controllers"],
  ["buderus-7747301952", "heating-controllers"],
  ["buderus-7738113208", "flue-systems"],
  ["buderus-roznimne-ziednannia", "branded-heating-accessories"],
  ["buderus-7736900106", "gas-boilers"],
  ["buderus-7716050064", "flue-systems"],
  ["buderus-7736700103", "pump-groups"],
  ["buderus-7738504943", "electric-boilers"], // Bosch Tronic Heat
  ["buderus-compress-3000-aw", "heat-pumps"],
  ["buderus-logamatic-rc310", "heating-controllers"]
];
const focusApproved = [
  ["focus-econet", "heating-sensors-modules"],
  ["focus-ш17-90", "pellet-hoppers-augers"],
  ["focus-пг90", "pellet-burners"],
  ["focus-komplekt-pidkliuchennia-4", "branded-heating-accessories"],
  ["focus-kmh200-260", "solid-fuel-boilers"],
  ["focus-kpl100ap-100-ph", "pellet-boilers"],
  ["focus-kpl100ap-100-ph90", "pellet-boilers"]
];
const focusExcluded = [
  ["focus-unreviewed", "heating-sensors-modules"],
  ["focus-пг100", "pellet-burners"],
  ["focus-кгг200", "solid-fuel-boilers"],
  ["focus-кпл100-120-пг100s", "pellet-boilers"],
  ["focus-parogenerator-700-kg-para-v-chas", "steam-generators"]
];
const selections = [
  ["baxi", baxiApproved, baxiExcluded],
  ["buderus", buderusApproved, buderusExcluded],
  ["focus", focusApproved, focusExcluded]
];
const installationSnapshot = {
  ...snapshot,
  products: [
    ...[...rehauIds, "rehau-unreviewed"].map(id =>
      product(id, { brandId: "rehau", primaryCategoryId: installation, title: "Кронштейн REHAU" })),
    ...selections.flatMap(([brandId, approved, excluded]) => [...approved, ...excluded]
      .map(([id, primaryCategoryId]) => product(id, { brandId, primaryCategoryId })))
  ],
  brands: ["rehau", "focus", "baxi", "buderus"].map(id => ({ id, name: id.toUpperCase(), visibility: "catalog" })),
  categories: [installation, "heating-sensors-modules", "gas-boilers", "flue-systems", "heat-pumps", "pump-groups",
    "heating-controllers", "electric-boilers", "branded-heating-accessories", "solar-thermal",
    "pellet-hoppers-augers", "pellet-burners", "solid-fuel-boilers", "pellet-boilers", "steam-generators"].map(id =>
    ({ id, parentId: null, slug: id, status: "active", visibility: "catalog" }))
};
const selection = new PublicVisibilityCatalogDataSource({
  source: new LocalCatalogDataSource({ snapshotProvider: () => installationSnapshot, publicOnly: true }),
  productIds: PUBLIC_PRODUCT_IDS, brandIds: PUBLIC_BRAND_IDS, brandCategoryScopes: PUBLIC_BRAND_CATEGORY_SCOPES
});
assert.equal((await selection.loadBootstrap()).categoryCounts[installation], rehauIds.length);
const entries = await selection.listProducts({ scopeBrand: "rehau", scopeCategory: installation });
assert.deepEqual(entries.products.map(item => item.id).sort(), [...rehauIds].sort());
assert.equal((await selection.loadFacets({ scopeBrand: "rehau" })).categoryCounts[installation], rehauIds.length);
assert.equal((await selection.search("Кронштейн")).totalProducts, rehauIds.length);
assert.equal(await selection.getProductById("rehau-unreviewed"), null);
assert.equal(await selection.getProductBySlug("rehau-unreviewed"), null);
assert.equal((await selection.getProductBySlug("focus-econet")).product.id, "focus-econet");
for (const [scopeBrand, approved, excluded] of selections) {
  assert.deepEqual((await selection.listProducts({ scopeBrand })).products.map(p => p.id).sort(),
    approved.map(([id]) => id).sort());
  assert.equal((await selection.search(scopeBrand.toUpperCase())).totalProducts, approved.length);
  for (const [id] of excluded) {
    assert.equal(await selection.getProductById(id), null, id);
    assert.equal(await selection.getProductBySlug(id), null, id);
  }
}

console.log(JSON.stringify({ status: "ok", suite: "catalog-visibility-qa", publicBrands: PUBLIC_BRAND_IDS, scopedBrands: PUBLIC_BRAND_CATEGORY_SCOPES.map(scope => scope.brandId) }));
