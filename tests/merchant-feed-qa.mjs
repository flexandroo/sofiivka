import assert from "node:assert/strict";
import merchantFeed, { merchantItems, merchantXml } from "../api/merchant-feed.mjs";
import { readPublicCatalog } from "../lib/catalog-seo-source.mjs";

const origin = "https://shop.example.test";
const config = { url: "https://catalog.example.test", publishableKey: "sb_publishable_test" };
const categories = [
  { id: "engineering", name: "Опалення & вода", status: "active" },
  { id: "valves", parentId: "engineering", name: "Клапани", status: "active" },
  { id: "future", name: "Прихована категорія", status: "draft" }
];
const product = {
  id: "article-123", slug: "valve-123", title: "Клапан <b>моделі A&B</b>", primaryCategoryId: "valves", brand: "Brand",
  publicationStatus: "published", images: ["/assets/valve.webp"],
  inventory: { status: "in_stock" }, pricing: { amount: 120.75, oldAmount: 140, priceStatus: "known", currency: "UAH", unit: "m" }
};
const excluded = [
  { inventory: { status: "unknown" } },
  { inventory: { status: "preorder" } },
  { pricing: { priceStatus: "on_request" } },
  { images: ["/assets/placeholder.png"] },
  { pricing: { ...product.pricing, currency: "EUR" } },
  { publicationStatus: "draft" },
  { primaryCategoryId: "future" },
  { slug: "" },
  { id: "x".repeat(51) }
];
const offers = [product, ...excluded.map((values, index) => ({ ...product, id: `excluded-${index}`, slug: `excluded-${index}`, ...values }))];
const items = merchantItems({ products: offers, categories }, origin);
assert.equal(items.length, 1);
for (const [unit, label] of [["m", "1 m"], ["m2", "1 sqm"]]) {
  const [measured] = merchantItems({ products: [{ ...product, pricing: { ...product.pricing, unit } }], categories }, origin);
  assert.equal(measured.unit_pricing_measure, label);
  assert.equal(measured.unit_pricing_base_measure, label);
}
assert.equal(items[0].id, product.id, "Merchant ID uses the same product identity as ecommerce events");
assert.equal(items[0].link, `${origin}/product/valve-123`);
assert.equal(items[0].price, "140.00 UAH");
assert.equal(items[0].sale_price, "120.75 UAH");
assert.equal(items[0].unit_pricing_measure, "1 m");
assert.equal(items[0].availability, "in_stock");
const xml = merchantXml(items, origin).join("");
assert.match(xml, /<g:title>Клапан моделі A&amp;B<\/g:title>/);
assert.match(xml, /<g:product_type>Опалення &amp; вода &gt; Клапани<\/g:product_type>/);
assert.doesNotMatch(xml, /<g:(?:gtin|mpn)>/);
assert.doesNotMatch(xml, /<g:google_product_category>/, "no guesses for unknown sections");
for (const [ean, expected] of [["5712608550331", "5712608550331"], ["5712608550332", undefined]]) {
  const coded = merchantItems({ products: [{ ...product, ean }], categories }, origin);
  assert.equal(coded[0].gtin, expected);
}

const exportProduct = (fields, category = "borehole-pumps") => merchantItems({
  products: [{ ...product, primaryCategoryId: category, ...fields }],
  categories: [{ ...categories[1], id: category, parentId: null }]
}, origin)[0];
const pump = exportProduct({ brandId: "wilo", sku: "6049339", brand: "Wilo" });
assert.equal(pump.gtin, "4044966515679");
assert.equal(pump.mpn, "6049339");
assert.equal(pump.google_product_category, "500100");
assert.match(merchantXml([pump], origin).join(""), /<g:google_product_category>500100<\/g:google_product_category>/);
assert.equal(exportProduct({ brandId: "termojet", sku: "84040025" }).mpn, "84040025");
assert.equal(exportProduct({ brandId: "tekk", sku: "1000003-48" }).mpn, "1000003-48");
assert.equal(exportProduct({ brandId: "ecosoft", sku: "MO550MECOSTD" }).mpn, "MO550MECOSTD");
assert.equal(exportProduct({ brandId: "unknown", sku: "6049339" }).mpn, undefined);
assert.equal(exportProduct({ brandId: "wilo", sku: "6049339-variant" }).gtin, undefined);
assert.equal(exportProduct({ brandId: "termojet", sku: "TJ-new_internal_record" }).mpn, undefined);
assert.equal(exportProduct({ brandId: "termojet", sku: "TJ-new_truba-termojet-pe-rt-16-2-6-bar-70-c-500m" }).mpn, "520472");
assert.equal(exportProduct({ mpn: "A".repeat(71) }).mpn, undefined);
assert.equal(exportProduct({ mpn: "AB-21" }).mpn, "AB-21");
assert.equal(exportProduct({ ean: "2000000000008" }).gtin, undefined, "restricted ranges are not global identifiers");
assert.equal(exportProduct({ title: "Скоба до такера Termojet" }, "underfloor-heating").google_product_category, "2380");
assert.equal(exportProduct({ title: "Труба Termojet" }, "underfloor-heating").google_product_category, "2216");
const oversized = [
  ...[200, 300, 500].map(size => "termojet-new_pidlogove-kriplennh-radiatoriv-krn-" + size),
  "termojet-new_truba-termojet-pe-rt-16-2-6-bar-70-c-500m"
].map((id, i) => ({ ...product, id, slug: "stable-" + i }));
const extended = merchantItems({ products: [product, ...oversized], categories }, origin);
assert.equal(extended.length, 5);
assert.deepEqual(extended[0], items[0]);
assert.equal(new Set(extended.map(({ id }) => id)).size, 5);
for (const [i, item] of oversized.entries()) {
  assert.ok(item.id.length > 50 && extended[i + 1].id.length <= 50);
  assert.equal(extended[i + 1].link, origin + "/product/" + item.slug);
}
const conflicting = { ...product, id: extended[1].id };
const unique = merchantItems({ products: [oversized[0], conflicting], categories }, origin);
assert.equal(unique.length, 1);
assert.equal(unique[0].link, items[0].link, "preserve the original holder of a conflicting ID");

// Large paginated feeds remain ordered and reject a release change in mid-read.
const fixture = Array.from({ length: 300 }, (_, index) => ({ ...product, id: `test-${index}`, slug: `test-${index}` }));
let active = 0;
let peak = 0;
let revision = "release-a";
const fetchCatalog = async (url, options) => {
  if (url.endsWith("/get_catalog_bootstrap")) return Response.json({ version: "release-a", totalProducts: fixture.length, categories });
  const { page_number: page, page_size: pageSize } = JSON.parse(options.body);
  active += 1;
  peak = Math.max(active, peak);
  await new Promise(resolve => setImmediate(resolve));
  active -= 1;
  return Response.json({
    version: revision, page, pageSize, total: fixture.length, hasMore: page * pageSize < fixture.length,
    products: fixture.slice((page - 1) * pageSize, page * pageSize)
  });
};
const catalog = await readPublicCatalog(config, { fetchImpl: fetchCatalog, requireComplete: true, concurrency: 2 });
assert.equal(peak, 2);
assert.deepEqual(catalog.products.map(item => item.id), fixture.map(item => item.id));
revision = "release-b";
await assert.rejects(readPublicCatalog(config, { fetchImpl: fetchCatalog, requireComplete: true, concurrency: 2 }), /Catalogue changed/);

// Verify the same HTTP handler used on Vercel, using explicit public catalogue fixtures.
const env = { SOFIEVKA_SITE_URL: origin, SUPABASE_URL: config.url, SUPABASE_PUBLISHABLE_KEY: config.publishableKey };
const requests = [];
const fetchFeed = async (url, options) => {
  requests.push(url);
  if (url.endsWith("/get_catalog_bootstrap")) return Response.json({ version: "release-a", totalProducts: offers.length, categories });
  const { page_number: page, page_size: pageSize } = JSON.parse(options.body);
  return Response.json({ version: "release-a", total: offers.length, products: offers, page, pageSize, hasMore: false });
};
async function request(method, headers = {}) {
  const body = [];
  const response = { headers: new Headers(), statusCode: 0, setHeader(name, value) { this.headers.set(name, value); }, write(value) { body.push(value); }, end(value) { if (value) body.push(value); } };
  await merchantFeed({ method, headers }, response, { env, fetchImpl: fetchFeed });
  return { status: response.statusCode, headers: response.headers, body: body.join("") };
}
let response = await request("GET");
assert.equal(response.status, 200);
assert.equal(response.headers.get("x-robots-tag"), "noindex");
assert.match(response.headers.get("content-type"), /^application\/xml/);
assert.equal(response.body, xml);
const etag = response.headers.get("etag");
assert.ok(etag);
response = await request("HEAD");
assert.equal(response.status, 200);
assert.equal(response.body, "");
assert.equal(response.headers.get("etag"), etag);
response = await request("GET", { "if-none-match": etag });
assert.equal(response.status, 304);
response = await request("POST");
assert.equal(response.status, 405);
assert.equal(requests.length, 2, "warm requests reuse the validated catalogue");

console.log(JSON.stringify({ status: "ok", suite: "merchant-feed-qa" }));
