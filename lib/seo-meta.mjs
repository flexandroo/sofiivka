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

// Preserve custom titles. Only site-generated patterns or an explicit price
// token may pick up a price. Never truncate a variant or unit to make it fit.
export function catalogProductTitle({ name, configured, model, sku, price }) {
  const template = seoText(configured);
  const fullName = seoText(name);
  // Standard Ukrainian thread abbreviations leave room for the size and SKU.
  const base = fullName.length > 60
    ? fullName.replace(/ із зовнішньою різьбою /g, " ЗР ").replace(/ із внутрішньою різьбою /g, " ВР ")
    : fullName;
  const identifier = sku && base.includes(sku) ? sku : model || sku;
  const fallback = snippetTitle(base + " | " + SITE_NAME, identifier);
  if (template.includes("{min}")) {
    const filled = price && template.replaceAll("{min}", price);
    if (!filled) return fallback;
    if (filled.length <= 60) return filled;
  } else if (template) {
    const plain = template.replace(/\s*(?:—\s*(?:характеристики(?: та ціна)?\s*\||купити в)|\|)\s*ТД «Софіївка»$/i, "");
    if (plain !== fullName) return snippetTitle(template, model || sku);
    if (!price) return snippetTitle(base === fullName ? template : base, identifier);
  }
  if (!price) return fallback;
  const priced = base + " — " + price;
  if (priced.length <= 60) return priced;
  // A short, real catalogue code distinguishes variants with long shared names.
  if (sku && sku.length <= 24 && /\d/.test(sku) && !fallback.includes(sku)) {
    const prefix = seoText(base.split(sku)[0], 59 - sku.length);
    return prefix + " " + sku;
  }
  return fallback;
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
