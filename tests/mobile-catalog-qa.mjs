import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { applyToShell, renderCategory } from "../api/seo-page.mjs";
import editorial from "../catalog/category-editorial.js";
import { warmClient } from "../catalog/early-reads.mjs";
import { SupabaseCatalogDataSource } from "../catalog/supabase-data-source.mjs";

const shell = '<html><head></head><body><div data-page-root></div></body></html>';
const script = readFileSync(new URL("../catalog/category-editorial.js", import.meta.url), "utf8");
const category = { id: "gas-boilers", slug: "gas-boilers", title: "Газові котли", status: "active" };
const node = (id, parentId) => ({ id, slug: id, status: "active", parentId });
const bootstrap = {
  categories: [
    category, node("heating"), node("hot-water-storage", "heating"), node("hot-water-tanks", "hot-water-storage"),
    node("automation", "heating"), node("room-thermostats", "automation")
  ],
  categoryCounts: { "gas-boilers": 28, "hot-water-tanks": 5, "room-thermostats": 4 }
};
const input = { category, bootstrap, origin: "https://shop.test" };
const page = renderCategory({ ...input, minimumPricing: { priceStatus: "known", amount: 30000, currency: "UAH" } });
assert.match(page.title, /^Газові котли від 30\s000 грн$/);
assert.doesNotMatch(renderCategory(input).title, /від|\{min\}|грн/);
const listing = { version: "v1", page: 1, pageSize: 24, total: 1, hasMore: false,
  products: [{ id: "a", title: "</script><img src=x>" }] };
const seed = { category: category.id, listing };
const html = applyToShell(shell, { ...page, firstListing: seed });
assert.doesNotMatch(html, /<img src=x>/);
assert.match(html, /id="ssr-first-listing"/);
const textContent = /id="ssr-category-guide">(.+?)<\/script>/.exec(html)[1];
const window = {};
runInNewContext(script, { window, document: { getElementById: () => ({ textContent }) } });
assert.deepEqual(JSON.parse(JSON.stringify(window.sofievkaCategoryEditorial.landings[category.id])), editorial.landings[category.id]);
assert.equal(window.sofievkaCategoryEditorial.landings["heat-pumps"], undefined);
assert.doesNotMatch(applyToShell(html, page), /id="ssr-first-listing"/);

// A zero count and a missing count both mean that no products are public.
// Filtered listings still use catalogue counts, not the filtered result size.
const showWithCounts = categoryCounts => renderCategory({ ...input, bootstrap: { ...bootstrap, categoryCounts }, filtered: true });
const fewer = showWithCounts({ "gas-boilers": 28, "hot-water-tanks": 0, "room-thermostats": 4 });
assert.doesNotMatch(applyToShell(shell, fewer), /hot-water-tanks/);
assert.match(fewer.body, /room-thermostats/);
assert.equal(fewer.guide.guide.links.length, 1);
const none = showWithCounts({ "gas-boilers": 28 });
assert.deepEqual(none.guide.guide.links, []);
assert.doesNotMatch(none.body, /<ul><\/ul>/);
assert.equal(renderCategory(input).guide.guide.links.length, 2, "new stock must restore links on later requests");

// Other brands still sell manifolds. Only the brand's own facet counts can enable its links.
const catalogUi = readFileSync(new URL("../catalog-ui.js", import.meta.url), "utf8");
const available = ["pipe-fittings", "underfloor-heating", "water-heating-pipes", "heating-fittings",
  "district-heating-pipes", "shutoff-valves", "district-heating-components"];
const installation = "pipe-installation-components";
const allIds = [...available, installation, "distribution-manifolds", "manifold-cabinets"];
assert.ok(editorial.landings[installation].faq.length >= 2);
async function brandTabs(scoped, brandId, ids) {
  const products = ids.map(primaryCategoryId => ({ primaryCategoryId, brandId }));
  const catalog = {
    brands: [{ id: brandId, name: brandId }], attributeDefinitions: {}, sourceMappings: { categoryMappings: {} },
    categoryById: Object.fromEntries(allIds.map(id => [id, { name: id, status: "active" }])),
    sectionById: { all: { id: "all" } }, resolveRoute: () => ({}), categoryUrl: id => "/catalog/" + id,
    products: [...products, { brandId: "other", primaryCategoryId: "distribution-manifolds" }],
    countForBrand: () => ids.length, countForCategory: () => 999
  };
  let requests = 0;
  const client = scoped && {
    listProducts: async () => ({ products: products.slice(0, 1), total: ids.length }),
    loadFacets: async query => {
      assert.equal(query.scopeBrand, brandId);
      requests++;
      return { categoryCounts: { "manifold-cabinets": 0, ...Object.fromEntries(ids.map(id => [id, 1])) } };
    }
  };
  const element = () => ({ addEventListener() {}, removeAttribute() {}, setAttribute() {}, closest: () => null,
    querySelectorAll: () => [], classList: { add() {}, remove() {}, toggle() {}, contains: () => true } });
  const tabs = element();
  const roots = { "[data-facet-root]": element(), "[data-catalog-products]": element(), "[data-brand-categories]": tabs };
  const runtime = { sofievkaCatalog: catalog, sofievkaCatalogScopedDataSource: client, addEventListener() {} };
  runInNewContext(catalogUi, { window: runtime, URLSearchParams, AbortController, console,
    location: { pathname: "/brands/" + brandId, search: "" }, requestAnimationFrame: callback => callback(),
    matchMedia: () => ({}), document: { ...element(), head: { hasAttribute: () => true }, querySelector: key => roots[key] } });
  await runtime.sofievkaCatalogUIReady;
  const ui = runtime.sofievkaCatalogUI;
  const initial = ui.render({ pageName: "brand" });
  assert.match(initial, /data-brand-categories/);
  assert.doesNotMatch(initial, /\?brand=/);
  ui.bind({ pageName: "brand", productCard: () => "" });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(requests, Number(scoped));
  assert.equal(tabs.hidden, !ids.length);
  assert.deepEqual([...tabs.innerHTML.matchAll(/href="([^"]+)"/g)].map(match => match[1]).sort(),
    ids.map(id => "/catalog/" + id + "?brand=" + brandId).sort());
}
for (const scoped of [false, true]) {
  await brandTabs(scoped, "rehau", available);
  await brandTabs(scoped, "rehau", [...available, installation]);
  await brandTabs(scoped, "rehau", []);
  await brandTabs(scoped, "termojet", ["distribution-manifolds"]);
}

// A framed category must show its final heading and intro before JavaScript,
// without leaving a duplicate H1 for readers with JavaScript turned off.
const frame = '<html><head></head><body><div data-page-root data-page-frame><main><div class="container page-frame" aria-hidden="true"></div><!--first-paint--></main></div></body></html>';
const initial = applyToShell(frame, page);
assert.equal(initial.match(/<h1>/g)?.length, 1);
assert.ok(initial.includes('<h1>Газові котли</h1>'));
assert.ok(initial.indexOf('<h1>') < initial.indexOf('<div class="container page-frame"'));
assert.ok(initial.indexOf('<h1>') < initial.indexOf('<section class="ssr-page">'));
assert.ok(initial.includes('<nav class="catalog-breadcrumbs"'));
assert.ok(initial.includes('<p>' + editorial.landings[category.id].intro + '</p>'));
assert.ok(initial.includes('id="schema-faq"'));
assert.ok(initial.includes('id="ssr-category-guide"'));
const filtered = applyToShell(frame, renderCategory({ ...input, filtered: true }));
assert.equal(filtered.match(/<h1>/g)?.length, 1);
assert.doesNotMatch(filtered, /catalog-intro--editorial/);
assert.ok(filtered.indexOf('<h1>') > filtered.indexOf('<section class="ssr-page">'));

const calls = [];
const client = { rpc: async name => {
  calls.push(name);
  return { data: name === "get_catalog_products" ? { ...listing, products: [{ id: "fresh" }] } : { version: "v1" } };
} };
const early = warmClient({}, false, "/product/hunter-btt-201", client);
assert.deepEqual(calls, ["get_catalog_bootstrap", "get_catalog_product_by_slug"]);
const source = new SupabaseCatalogDataSource({ client: early });
assert.equal(source.seedFirstListing(seed), false, "no unverified revision");
await source.loadBootstrap();
await source.getProductBySlug("hunter-btt-201");
assert.equal(calls.length, 2);
assert.equal(source.seedFirstListing({ ...seed, listing: { ...listing, version: "stale" } }), false);
assert.equal(source.seedFirstListing(seed), true);
assert.equal((await source.listProducts({ scopeCategory: category.id })).products[0].id, "a");
assert.equal(calls.length, 2);
for (const diff of [{ page: 2 }, { brandIds: ["wilo"] }, { sort: "price-asc" }, { q: "boiler" }, { minPrice: 90 }]) {
  assert.equal((await source.listProducts({ scopeCategory: category.id, ...diff })).products[0].id, "fresh");
}
assert.equal(source.seedFirstListing({ brand: "wilo", listing }), true);
assert.equal((await source.listProducts({ scopeCategory: "all", scopeBrand: "wilo" })).products[0].id, "a");
const fallback = warmClient({}, true, "/", { rpc: async () => {
  if (!calls.includes("miss")) { calls.push("miss"); throw Error("offline"); }
  return "retry";
} });
assert.equal(await fallback.rpc("get_catalog_version"), "retry");

const intros = new Set();
const questions = new Set();
for (const [id, guide] of Object.entries(editorial.landings)) {
  if (["smart-home", "climate"].includes(id)) continue;
  const description = guide.description || guide.intro;
  assert.ok(guide.heading && description.length >= 120 && description.length <= 160 && !intros.has(description), id);
  intros.add(description);
  assert.ok(guide.sections.length >= 2 && guide.faq.length >= 2 && guide.links.length >= 2, id);
  for (const [question, answer] of guide.faq) {
    assert.ok(question.endsWith("?") && answer && !questions.has(question), question);
    questions.add(question);
  }
  for (const [path, label] of guide.links) assert.ok(/^\/[a-z]/.test(path) && label, path);
}
assert.ok(intros.size >= 91);
console.log(JSON.stringify({ suite: "mobile-catalog", guides: intros.size, questions: questions.size }));
