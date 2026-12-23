// Read-only inventory of the public selection. Optional CSV contains only public product fields.
// Run from a full checkout with assets: node scripts/audit-public-catalog.mjs [output.csv]
import { readPublicCatalog, productPath } from "../lib/catalog-seo-source.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const base = "https://sofievka.vercel.app";
const config = await (await fetch(base + "/catalog-runtime-config.js", { signal: AbortSignal.timeout(20000) })).text();
const url = /"url":"(https:[^"]+)"/.exec(config)?.[1];
const publishableKey = /sb_publishable_[A-Za-z0-9_-]+/.exec(config)?.[0];
if (!url || !publishableKey) throw Error("Missing public catalogue configuration");
const { products, totalProducts, categories } = await readPublicCatalog({ url, publishableKey }, { requireComplete: true, concurrency: 3 });
const names = new Map(categories.map(c => [c.id, c.title]));
const rows = [["Бренд","Категорія","Артикул","Назва","Ціна, грн","Статус складу","Фото","Параметри фільтрів","Сторінка"]];
const counts = { totalProducts, photos: 0, noPhoto: 0, missingFile: 0, external: 0, noFilters: 0, priced: 0 };
const missing = [];
const byImage = new Map();
const status = { unknown: "Уточнити", in_stock: "В наявності", out_of_stock: "Немає", preorder: "Передзамовлення", discontinued: "Знято з виробництва" };
for (const product of products) {
  const images = product.images || [];
  let photo = images.length ? "Є" : "Потрібне фото";
  if (!images.length) counts.noPhoto++;
  for (const src of images) {
    counts.photos++;
    byImage.set(src, (byImage.get(src) || 0) + 1);
    const image = new URL(src, base);
    if (image.origin !== base) { counts.external++; photo = "Зовнішнє фото"; continue; }
    const local = path.resolve(root, "." + decodeURIComponent(image.pathname));
    if (!local.startsWith(path.join(root, "assets") + path.sep) || !fs.statSync(local, { throwIfNoEntry: false })?.size) {
      counts.missingFile++;
      missing.push([product.id, image.pathname]);
      photo = "Перевірити файл";
    }
  }
  const filters = Object.keys(product.normalizedAttributes || {}).length;
  if (!filters) counts.noFilters++;
  const amount = product.pricing?.amount;
  if (amount > 0) counts.priced++;
  rows.push([product.brandId, names.get(product.primaryCategoryId), product.sku, product.title, amount > 0 ? String(amount).replace(".", ",") : "",
    status[product.inventory?.status] || product.inventory?.status, photo, filters, base + productPath(product)]);
}
if (process.argv[2]) {
  const csv = value => {
    const text = String(value ?? "").replace(/[\r\n]+/g, " ");
    return '"' + (/^\s*[=+@-]/.test(text) ? "'" : "") + text.replaceAll('"','""') + '"';
  };
  fs.writeFileSync(process.argv[2], "\uFEFF" + rows.map(row => row.map(csv).join(";")).join("\r\n"), { flag: "wx" });
}
console.log(JSON.stringify({ ...counts, uniqueImages: byImage.size, topReuse: Math.max(...byImage.values()), missing: missing.slice(0, 5) }));
