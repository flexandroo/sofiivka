export const SITE_NAME = "ТД «Софіївка»";

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

export const jsonForScript = data => JSON.stringify(data).replace(/</g, "\\u003c");

export function seoText(value, limit = Infinity) {
  const text = String(value ?? "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  if (text.length <= limit) return text;
  const fragment = text.slice(0, limit - 1);
  const space = fragment.lastIndexOf(" ");
  return `${space > limit * 0.8 ? fragment.slice(0, space) : fragment.trimEnd()}…`;
}

export function snippetTitle(value, model = "") {
  const title = seoText(value);
  if (title.length <= 60) return title;
  const withoutStore = title.replace(/\s*\|\s*ТД «Софіївка»$/, "");
  if (withoutStore.length <= 60) return withoutStore;
  const shortened = seoText(withoutStore, 60);
  if (model && model.length <= 24 && withoutStore.includes(model) && !shortened.includes(model)) {
    return `${seoText(withoutStore.split(model)[0], 59 - model.length)} ${model}`;
  }
  return shortened;
}

// Do not split a part number, its units or the last word in a product title.
function titlePrefix(text, limit) {
  let out = "";
  for (const word of text.split(" ")) {
    if ((out ? out.length + 1 : 0) + word.length > limit) break;
    out += (out ? " " : "") + word;
  }
  return out.replace(/\s+(?:з накидною|з плоским|для мідної|різьбового|трубопровідної|з|із|зі|по|для|до|під|і|на|в|у|та|без|або|від|DN|SDR)$/iu, "")
    .replace(/\s*\([^)]*$/, "").replace(/[\s,.:/|—–-]+$/, "");
}

function compactName(name) {
  if (name.length <= 60) return name;
  return name.replace(/^Комплектуюча колодязя REHAU AWASCHACHT PP ущільнення /, "Ущільнення REHAU AWASCHACHT PP ")
    .replace(/^Комплектуюча трубопровідної системи General Fittings /, "Деталь трубопроводу General Fittings ")
    .replace(/^Комплект різьбового приєднання General Fittings /, "Комплект для з’єднання General Fittings ")
    .replace(/ (?:із|з) зовнішньою різьбою /g, " ЗР ").replace(/ (?:із|з) внутрішньою різьбою /g, " ВР ")
    .replace(/(\d) × (?=\d)/g, "$1×").replace(/(\d) °/g, "$1°")
    .replace(/(\d) - (?=\d)/g, "$1-").replace(/\s+,/g, ",");
}

function variantTitle(name, sku, model, brand) {
  if (name.length <= 60) return name;
  const code = [sku, model].find(value => value && value.length <= 26 && /\d/.test(value)
    && !/^(?:altep|baxi|buderus|focus)-|^tj-new_/i.test(value) && (value === sku || name.includes(value)));
  if (!code) return titlePrefix(name, 60);
  const index = name.indexOf(code);
  const head = index < 0 ? name : name.slice(0, index).trim();
  const budget = 59 - code.length;
  let prefix = titlePrefix(head, budget);
  if (brand) {
    const pos = head.toLowerCase().indexOf(brand.toLowerCase());
    if (pos >= 0 && prefix.length < pos + brand.length && brand.length < budget) {
      // Keep the spelling in the catalogue (e.g. REHAU vs Rehau).
      const type = titlePrefix(head.slice(0, pos).trim(), budget - brand.length - 1);
      prefix = [type, head.slice(pos, pos + brand.length)].filter(Boolean).join(" ");
    }
  }
  return [prefix, code].filter(Boolean).join(" ");
}

// Imported titles can already be shortened in the database. Recover the full
// identity before budgeting for a shop suffix or a live, unit-aware price.
export function catalogProductTitle({ name, configured, model, sku, price, brandId, brand, summary }) {
  const full = seoText(name);
  const template = seoText(configured);
  const plain = template.replace(/\s*(?:—\s*(?:характеристики(?: та ціна)?\s*\||купити в)|\|)\s*ТД «Софіївка»$/i, "");
  const importedPrefix = ["rehau", "valrom", "general-fittings", "tweetop"].includes(brandId)
    && full.startsWith(plain.replace(/…$/, "")) && (plain.endsWith("…") || plain.length >= 30);
  if (template.includes("{min}")) {
    const filled = price && template.replaceAll("{min}", price);
    if (filled && filled.length <= 60) return filled;
  } else if (template && plain !== full && !importedPrefix) {
    if (sku && template.endsWith(" " + sku) && template.length > 60) {
      return variantTitle(template, sku, model, brand);
    }
    return snippetTitle(template, model || sku);
  }
  let base = compactName(full);
  if (brandId === "hunter" && sku && full.startsWith("Hunter ") && full.endsWith(" " + sku)) {
    base = full.replace(/^Hunter (\S+) \1(?= |$)/, "Hunter $1");
    const type = /^(.+?) Hunter серії .+, артикул /u.exec(summary)?.[1];
    if (type && !type.includes(" або ")) {
      const compact = type + " Hunter " + sku;
      if ((type + " " + base).length <= 60) base = type + " " + base;
      else if (compact.length <= 60) base = compact;
    }
  }
  if (price && (base + " — " + price).length <= 60) return base + " — " + price;
  if (base.length > 60) return variantTitle(base, sku, model, brand);
  if (!price && (base + " | " + SITE_NAME).length <= 60) return base + " | " + SITE_NAME;
  return base;
}

export function productGtin(product) {
  const rows = [...(product?.unmappedAttributes || []), ...(product?.sourceAttributes || [])];
  const codes = [product?.ean, product?.gtin, product?.normalizedAttributes?.gtin, product?.normalizedAttributes?.ean,
    ...rows.filter(item => /^(ean|gtin|штрих)/i.test(String(item?.label || "").trim())).map(item => item.value)];
  for (const value of codes) {
    const digits = String(value ?? "").trim().replace(/[\s-]/g, "");
    if (!/^(?:\d{8}|\d{12,14})$/.test(digits) || /^0+$/.test(digits)) continue;
    const sum = [...digits].reverse().reduce((n, d, i) => n + Number(d) * (i % 2 ? 3 : 1), 0);
    if (sum % 10 === 0) return digits;
  }
  return "";
}

export function organizationSchema(origin) {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${origin}/#organization`,
    name: "Торговий дім «Софіївка»",
    url: `${origin}/`,
    logo: `${origin}/assets/icon-512.png`
  };
}

export function schemaMarkup(id, data) {
  return `<script type="application/ld+json" id="${id}">${jsonForScript(data)}</script>`;
}

export function faqSchema(questions) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: questions.map(([question, answer]) => ({
      "@type": "Question", name: question,
      acceptedAnswer: { "@type": "Answer", text: answer }
    }))
  };
}
