// Server first paint for product, category and brand pages. These pages are rendered in the browser, so their raw
// HTML used to be an empty shell: crawlers and link previews saw "Товар | ТД «Софіївка»" and an unknown address
// answered 200. Here the shell gets the real title, description, canonical, Open Graph, JSON-LD and readable content
// from the same public RPCs the storefront uses, and an unknown address answers 404. The client still renders the
// page as before and replaces this markup.
//
// A temporary data failure keeps the shell available for the browser and gives crawlers a retryable response.
import salesUnits from "../catalog/sales-units.js";
import legacyCatalogRouting from "../catalog/routing.js";
import sourceMappings from "../catalog/source-mappings.js";
import categoryEditorial from "../catalog/category-editorial.js";
import { isPostSlug, renderPostPage } from "../lib/seo-post.mjs";
import { catalogProductTitle, escapeHtml, faqSchema, jsonForScript, organizationSchema, productGtin, schemaMarkup, seoText as clean, SITE_NAME, snippetTitle } from "../lib/seo-meta.mjs";
import { PUBLIC_BRAND_CATEGORY_SCOPES, PUBLIC_BRAND_IDS, PUBLIC_PRODUCT_IDS } from "../catalog/public-product-ids.mjs";
import { isRehauAssembly } from "../catalog/rehau-storefront.mjs";
import { sortStorefrontProducts } from "../catalog/storefront-order.mjs";

export { escapeHtml, productGtin };
const REQUEST_TIMEOUT_MS = 4000;
const BOOTSTRAP_TTL_MS = 5 * 60 * 1000;
const SHELL_TTL_MS = 5 * 60 * 1000;
const LISTING_SIZE = 24;
const MAX_SPECIFICATIONS = 40;
const MAX_PARAGRAPHS = 8;
const CACHE_PAGE = "public, max-age=0, s-maxage=300, stale-while-revalidate=86400";
const CACHE_MISSING = "public, max-age=0, s-maxage=60";
const CACHE_FALLBACK = "no-store";
const TRACKING_PARAM = /^(utm_|gclid$|dclid$|fbclid$|gad_source$|gad_campaignid$|gbraid$|wbraid$|msclkid$|srsltyid$)/i;

// In a framed shell (header, placeholders and footer from the build) the content waits hidden for the client
// render; the shell's <noscript> style shows it to visitors without JavaScript.
const FIRST_PAINT_STYLE = `<style>[data-page-frame] .ssr-page{display:none}.ssr-page{min-height:100vh;padding:132px 0 48px;line-height:1.5}.ssr-page h1{margin:12px 0}.ssr-page img{display:block;max-width:320px;height:auto;margin:16px 0}.ssr-page dl{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:4px 16px;max-width:720px}.ssr-page dd{margin:0}.ssr-page ul{padding-left:20px}.ssr-price{font-size:24px;font-weight:700}</style>`;

const money = amount => `${new Intl.NumberFormat("uk-UA", { maximumFractionDigits: 2 }).format(Number(amount) || 0)} грн`;

function knownPrice(pricing) {
  const amount = Number(pricing?.amount);
  return pricing?.priceStatus === "known" && Number.isFinite(amount) && amount > 0 ? amount : null;
}

function titleWithPrice(template, price, fallback) {
  if (!template.includes("{min}")) return template;
  return price ? template.replaceAll("{min}", price) : fallback;
}

export function resolveSiteOrigin(env = process.env) {
  const candidate = String(env.SOFIEVKA_SITE_URL || "").trim()
    || (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : "https://sofievka.vercel.app");
  return new URL(candidate).origin;
}

const absolute = (href, origin) => {
  try { return new URL(href, origin).href; } catch { return ""; }
};

// Category lookups over the bootstrap taxonomy: the same rule as catalog/routing.js and the sitemap.
export function createTaxonomy(categories = []) {
  const visible = category => category?.status === "active" && (category.visibility || "catalog") === "catalog";
  const byId = new Map(categories.map(category => [category.id, category]));
  const childrenOf = parentId => categories
    .filter(category => visible(category) && (category.parentId || null) === parentId)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const chain = category => {
    const result = [];
    for (let current = category; current && result.length <= 10; current = current.parentId ? byId.get(current.parentId) : null) {
      result.unshift(current);
    }
    return result;
  };
  const pathOf = category => `/catalog/${chain(category).map(item => encodeURIComponent(item.slug)).join("/")}`;
  const resolve = segments => {
    let current = null;
    for (const segment of segments) {
      current = childrenOf(current?.id ?? null).find(category => category.slug === segment);
      if (!current) return null;
    }
    return current;
  };
  return { byId, childrenOf, chain, pathOf, resolve };
}

export function hasFilterParams(search = "") {
  for (const key of new URLSearchParams(search).keys()) if (!TRACKING_PARAM.test(key)) return true;
  return false;
}

function crumbsMarkup(items, catalog = false) {
  const parts = items.map((item, index) => index === items.length - 1
    ? `<span aria-current="page">${escapeHtml(item.name)}</span>`
    : `<a href="${escapeHtml(item.href)}">${escapeHtml(item.name)}</a>`);
  if (catalog) return `<nav class="catalog-breadcrumbs" aria-label="Хлібні крихти">${parts.join('<span aria-hidden="true">/</span>')}</nav>`;
  return `<nav class="page-breadcrumbs" aria-label="Хлібні крихти">${parts.join(" / ")}</nav>`;
}

function breadcrumbSchema(items, origin) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem", position: index + 1, name: item.name, item: absolute(item.href, origin)
    }))
  };
}

function categoryCrumbs(taxonomy, category, fullNames = false) {
  const items = [{ name: "Головна", href: "/" }, { name: "Каталог", href: "/catalog" }];
  if (category) for (const item of taxonomy.chain(category)) items.push({ name: (fullNames && item.name) || item.shortTitle || item.title, href: taxonomy.pathOf(item) });
  return items;
}

function priceLabel(pricing, product) {
  if (knownPrice(pricing)) return salesUnits.price(pricing.amount, pricing.unit, money);
  return salesUnits.requestLabel(product) || "Ціну уточнюйте";
}

const AVAILABILITY_LABEL = {
  in_stock: "В наявності",
  out_of_stock: "Немає в наявності",
  preorder: "Під замовлення",
  discontinued: "Знято з виробництва"
};
const availabilityLabel = status => AVAILABILITY_LABEL[status] || "Наявність уточнюйте";

function specificationsOf(product) {
  const seen = new Set();
  const items = [];
  for (const attribute of product.catalogAttributes || []) {
    if (attribute.id === "productType" || attribute.value === null || attribute.value === undefined || attribute.value === "") continue;
    const label = clean(attribute.label).replace(/,\s*[^,]+$/, attribute.unit ? "" : "$&");
    if (!label || seen.has(label)) continue;
    seen.add(label);
    const value = Array.isArray(attribute.value) ? attribute.value.join(", ") : attribute.value;
    items.push([label, clean(attribute.unit ? `${value} ${attribute.unit}` : value)]);
    if (items.length >= MAX_SPECIFICATIONS) break;
  }
  return items;
}

function paragraphsOf(product) {
  const fromSections = (product.descriptionSections || []).flatMap(section => section?.paragraphs || []);
  const source = fromSections.length ? fromSections : String(product.fullDescription || product.description || product.shortDescription || "").split(/\n{2,}/);
  return source.map(paragraph => clean(paragraph)).filter(Boolean).slice(0, MAX_PARAGRAPHS);
}

// Same rules as page-shell.js (displaySku, shortSeoTitle, productGtin); tests/seo-page-qa.mjs keeps them in step.
// Import placeholders («altep-p20-5», «baxi-аксесуари-…», «TJ-new_…») are not manufacturer codes.
export function displaySku(product) {
  const sku = String(product?.sku || product?.id || "").trim();
  if (!sku) return "";
  if (/^(altep|baxi|buderus|focus)-/i.test(sku) || /^tj-new_/i.test(sku) || /запит/i.test(sku)) return "";
  const brand = String(product?.brandId || product?.brand || "").trim().toLowerCase().replace(/\s+/g, "-");
  if (brand && sku.toLowerCase().startsWith(`${brand}-`) && sku === sku.toLowerCase() && /[a-zа-яіїєґ]{3,}-[a-zа-яіїєґ0-9]/.test(sku.slice(brand.length + 1))) return "";
  if (sku.toLowerCase() === String(product?.title || "").trim().toLowerCase()) return "";
  if (/^[А-ЯІЇЄҐ][а-яіїєґ’']{3,}\s/.test(sku)) return "";
  return sku;
}

// Search results show about 60 characters of a title: the generic tail goes first, the shop name stays.
export function shortSeoTitle(title) {
  let text = String(title || "").replace(/\s+/g, " ").trim();
  if (text.length > 65) text = text.replace(/\s+—\s+характеристики(?: та ціна)?(?=\s*\|)/i, "");
  return text;
}

// Rebuild only recognizable import templates. Editors' descriptions remain
// authoritative. Include complete facts, never a fragment of a specification.
function catalogDescription({ product, summary, sku, label, status, category }) {
  const name = clean(product.title);
  const brand = product.brandId;
  const imported = summary.startsWith(name + ". ") || summary.startsWith(name + ": ");
  const hunter = brand === "hunter" && sku && summary.endsWith("артикул " + sku + ".") && summary.includes(" Hunter серії ");
  const fitting = imported && ["rehau", "general-fittings", "valrom"].includes(brand)
    && (/…$|Характеристики, фото|Технічні характеристики|розмір приєднання|документація/u.test(summary));
  const boiler = imported && /: підтверджені характеристики, офіційні фото та документи /u.test(summary);
  const generic = (summary === name + "." || summary === name)
    || (imported && /: (характеристики, фото та допомога з підбором від ТД|офіційні характеристики, (?:функції|ціна), фото)/u.test(summary));
  const pipe = imported && brand === "tweetop" && /Характеристики та документи виробника/u.test(summary);
  if (!(hunter || fitting || boiler || generic || pipe)) return "";
  const parts = [];
  const length = () => parts.join(" ").length;
  const add = value => {
    if (!value || /…$/.test(value)) return;
    const sentence = value.endsWith(".") ? value : value + ".";
    if (length() + (parts.length ? 1 : 0) + sentence.length <= 158) parts.push(sentence);
  };
  if (hunter) {
    add(summary.replace(" серії " + sku + ", артикул " + sku + ".", " " + sku + "."));
  } else {
    add(name.replace(/\s+,/g, ",").replace(/(\d) °/g, "$1°"));
  }
  if (!parts.length) return "";
  if (sku && !parts[0].includes(sku)) add("Артикул " + sku);
  if (label) add("Ціна " + label);
  if (pipe) add(summary.slice(name.length + 2).split(". Характеристики")[0]);
  if (fitting) {
    const facts = summary.slice(name.length + 2).split(/\.\s+(?:Характеристики|Технічні характеристики|ТД «)/u)[0];
    if (brand === "general-fittings") {
      const finish = /(?:^|, )виконання ([^.…]+)/u.exec(facts)?.[1];
      if (finish && !facts.endsWith("…") && !name.includes(finish)) add(finish);
    }
    if (brand === "rehau") {
      for (const item of facts.split(/;\s*/)) {
        const match = /^([^:]{2,45}): (.+)$/u.exec(item);
        if (!match || /^(?:Інше|Ні|Так|[-–—])\.?$/iu.test(match[2]) || name.includes(match[2])) continue;
        if (match[2].endsWith("…") || name.includes("DN " + match[2].replace(/ мм$/, ""))) continue;
        add(item[0].toUpperCase() + item.slice(1).replace(": ", " — "));
      }
    }
  }
  if (length() < 120 && category?.title && !name.toLowerCase().includes(category.title.toLowerCase())) {
    add("Розділ «" + category.title + "»");
  }
  if (length() < 120 && !label) {
    add(status === "unknown" ? "Ціну й наявність уточнюйте в менеджера" : "Ціну уточнюйте в менеджера");
  } else if (length() < 120 && status === "unknown") add("Наявність уточнюйте в менеджера");
  if (length() < 120) add("Допоможемо з підбором у ТД «Софіївка»");
  return parts.join(" ");
}

export function renderProduct({ product, relatedProducts = [], bootstrap, origin }) {
  const taxonomy = createTaxonomy(bootstrap.categories);
  const brand = (bootstrap.brands || []).find(item => item.id === product.brandId);
  const category = taxonomy.byId.get(product.primaryCategoryId);
  const path = product.slug ? `/product/${encodeURIComponent(product.slug)}` : `/product?id=${encodeURIComponent(product.id)}`;
  const url = absolute(path, origin);
  const pricing = product.pricing || {};
  const price = knownPrice(pricing);
  const sku = displaySku(product);
  const label = price && pricing.currency === "UAH" ? priceLabel(pricing) : null;
  const summary = clean(product.seo?.description || product.shortDescription || product.description || product.title);
  const title = catalogProductTitle({ name: product.title, configured: shortSeoTitle(clean(product.seo?.title)),
    model: clean(product.model), sku, price: label, brandId: product.brandId, brand: brand?.name, summary });
  const status = product.inventory?.status;
  const details = [catalogDescription({ product, summary, sku, label, status, category }) || summary];
  const modelTemplate = product.model && summary.includes(product.model)
    && /: офіційні характеристики, застосування, фото та документи виробника\.$|: офіційно підтверджені технічні характеристики та документи\.$/.test(summary);
  if (details[0] === summary && summary.length < 120 && (!product.seo?.description || (sku && summary.includes(sku)) || modelTemplate)) {
    const append = sentence => {
      if (details.join(" ").length + 1 + sentence.length <= 160) details.push(sentence);
    };
    if (label && !/грн|₴/.test(summary)) append("Ціна " + label + ".");
    if (sku && !summary.includes(sku)) append("Артикул " + sku + ".");
    if (details.join(" ").length < 120 && category?.title && !summary.toLowerCase().includes(category.title.toLowerCase())) {
      append("Розділ «" + category.title + "».");
    }
    if (details.join(" ").length < 120 && status === "unknown" && !/наявн|складі|передзамов/i.test(summary)) {
      append("Наявність уточнюйте в менеджера.");
    }
  }
  const description = clean(details.join(" "), 160);
  const gtin = productGtin(product);
  const images = (product.images || []).map(image => absolute(typeof image === "string" ? image : image?.url || image?.src, origin)).filter(Boolean);
  const crumbs = [...categoryCrumbs(taxonomy, category), { name: clean(product.title), href: path }];
  const availability = { in_stock: "InStock", out_of_stock: "OutOfStock", preorder: "PreOrder", discontinued: "Discontinued" }[status];
  const productSchema = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: clean(product.title),
    url,
    ...(sku ? { sku } : {}),
    ...(gtin ? { gtin } : {}),
    ...(images.length ? { image: images.slice(0, 20) } : {}),
    ...(description ? { description } : {}),
    ...(brand ? { brand: { "@type": "Brand", name: brand.name } } : {}),
    ...(category ? { category: category.title } : {}),
    ...(price ? { offers: {
      "@type": "Offer", url, price: String(price), priceCurrency: pricing.currency || "UAH",
      itemCondition: "https://schema.org/NewCondition",
      seller: { "@id": `${origin}/#organization` },
      ...(salesUnits.code(pricing.unit) !== "piece" ? { priceSpecification: {
        "@type": "UnitPriceSpecification", price: String(price), priceCurrency: pricing.currency || "UAH",
        referenceQuantity: { "@type": "QuantitativeValue", value: 1, unitText: salesUnits.label(pricing.unit) }
      } } : {}),
      ...(availability ? { availability: `https://schema.org/${availability}` } : {})
    } } : {})
  };
  const specifications = specificationsOf(product);
  const related = relatedProducts.filter(item => item?.slug).slice(0, 8);
  const oldPrice = price && Number(pricing.oldAmount) > price ? `<s>${escapeHtml(priceLabel({ ...pricing, amount: pricing.oldAmount }))}</s> ` : "";
  const body = `<article class="ssr-page"><div class="container">${crumbsMarkup(crumbs)}
<h1>${escapeHtml(product.title)}</h1>
<p>${brand ? `<a href="/brands/${escapeHtml(encodeURIComponent(brand.id))}">${escapeHtml(brand.name)}</a> · ` : ""}${sku ? `Артикул: ${escapeHtml(sku)}` : ""}</p>
${images[0] ? `<img src="${escapeHtml(images[0])}" alt="${escapeHtml(clean(product.title))}" width="320" height="320" fetchpriority="high" decoding="async">` : ""}
<p class="ssr-price">${oldPrice}${escapeHtml(priceLabel(pricing, product))}</p>
<p>${escapeHtml(availabilityLabel(status))}</p>
${paragraphsOf(product).map(paragraph => `<p>${escapeHtml(paragraph)}</p>`).join("\n")}
${specifications.length ? `<h2>Характеристики</h2><dl>${specifications.map(([label, value]) => `<dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd>`).join("")}</dl>` : ""}
${related.length ? `<h2>Схожі товари</h2><ul>${related.map(item => `<li><a href="/product/${escapeHtml(encodeURIComponent(item.slug))}">${escapeHtml(item.title)}</a></li>`).join("")}</ul>` : ""}
</div></article>`;
  return {
    title, description, canonical: url, robots: "index,follow", ogType: "product", image: images[0] || "",
    schemas: { ...(price ? { "schema-product": productSchema } : {}), "schema-breadcrumbs": breadcrumbSchema(crumbs, origin) },
    body
  };
}

function listingMarkup(products) {
  if (!products.length) return "";
  return `<h2>Товари</h2><ul>${products.filter(item => item?.slug).map(item => `<li><a href="/product/${escapeHtml(encodeURIComponent(item.slug))}">${escapeHtml(item.title)}</a> — ${escapeHtml(priceLabel(item.pricing, item))}</li>`).join("")}</ul>`;
}

function collectionSchema(url, name, description, products, origin) {
  const items = products.filter(product => product?.slug).map((product, index) => ({
    "@type": "ListItem",
    position: index + 1,
    name: clean(product.title),
    url: absolute(`/product/${encodeURIComponent(product.slug)}`, origin)
  }));
  return {
    "@context": "https://schema.org", "@type": "CollectionPage", url, name, description,
    ...(items.length ? { mainEntity: { "@type": "ItemList", itemListElement: items } } : {})
  };
}

export function renderCategory({ category, products = [], minimumPricing, total = 0, bootstrap, origin, filtered = false }) {
  const taxonomy = createTaxonomy(bootstrap.categories);
  const path = taxonomy.pathOf(category);
  const canonical = absolute(path, origin);
  const crumbs = categoryCrumbs(taxonomy, category);
  const heading = clean(category.title || category.name);
  // Use the same unfiltered counts as the navigation and sitemap. Share the
  // result with the browser via ssr-category-guide, without mutating a guide
  // used by subsequent requests when the assortment changes.
  const guide = categoryEditorial.landings[category.id];
  const landing = guide && bootstrap.categoryCounts ? {
    ...guide,
    links: guide.links.filter(([href]) => {
      if (!href.startsWith("/catalog/")) return true;
      const target = taxonomy.resolve(href.slice("/catalog/".length).split("/").map(safeDecode));
      return target && Number(bootstrap.categoryCounts[target.id]) > 0;
    })
  } : guide;
  const intro = landing?.intro || clean(category.description || category.seo?.description);
  const description = clean(landing?.description || landing?.intro || category.seo?.description || intro || heading, 160);
  const fallbackTitle = landing?.title || `${heading} | ${SITE_NAME}`;
  const configuredTitle = clean(category.seo?.title || category.metaTitle);
  const minimum = knownPrice(minimumPricing) ? priceLabel(minimumPricing) : null;
  const template = configuredTitle.includes("{min}") ? configuredTitle
    : landing ? (landing.titleWithPrice || heading + " від {min}") : configuredTitle || fallbackTitle;
  const priced = titleWithPrice(template, minimum, fallbackTitle);
  // The unit and currency must fit as a whole. Never shorten part of a price.
  const title = snippetTitle(minimum && template.includes("{min}") && priced.length > 60 ? fallbackTitle : priced);
  const preview = landing?.image || categoryEditorial.landings[taxonomy.chain(category)[0]?.id]?.image;
  const children = taxonomy.childrenOf(category.id).filter(child => !bootstrap.categoryCounts || Number(bootstrap.categoryCounts[child.id]) > 0);
  const count = bootstrap.categoryCounts ? Number(bootstrap.categoryCounts[category.id]) || 0 : total;
  // The introductory copy is independent of stock and filtering. Paint it
  // immediately on a populated, unfiltered category while the listing loads.
  const firstIntro = landing && count > 0 && !filtered
    ? categoryEditorial.introMarkup(heading, intro, crumbsMarkup(categoryCrumbs(taxonomy, category, true), true), escapeHtml)
    : "";
  const fallbackIntro = firstIntro ? "" : crumbsMarkup(crumbs) + `<h1>${escapeHtml(heading)}</h1>` + (intro ? `<p>${escapeHtml(intro)}</p>` : "");
  const body = `${firstIntro}<section class="ssr-page"><div class="container">${fallbackIntro}
${children.length ? `<h2>Розділи</h2><ul>${children.map(child => `<li><a href="${escapeHtml(taxonomy.pathOf(child))}">${escapeHtml(child.title)}</a>${child.description ? `<p>${escapeHtml(clean(child.description))}</p>` : ""}</li>`).join("")}</ul>` : ""}
${listingMarkup(products)}
${landing ? categoryEditorial.markup(landing, escapeHtml) : ""}
</div></section>`;
  return {
    title, description, canonical,
    robots: filtered || count === 0 ? "noindex,follow" : "index,follow",
    ogType: "website",
    image: preview || "",
    imageSize: preview ? { width: 1200, height: 630 } : null,
    firstIntro,
    guide: landing && { id: category.id, guide: landing },
    schemas: {
      "schema-breadcrumbs": breadcrumbSchema(crumbs, origin),
      "schema-collection": collectionSchema(canonical, heading, description, products, origin),
      ...(landing?.faq.length ? { "schema-faq": faqSchema(landing.faq) } : {})
    },
    body
  };
}

export function renderBrand({ brand, products = [], bootstrap, origin, filtered = false }) {
  const path = `/brands/${encodeURIComponent(brand.id)}`;
  const crumbs = [{ name: "Головна", href: "/" }, { name: "Бренди", href: "/brands" }, { name: brand.name, href: path }];
  const description = clean(brand.seo?.description || brand.description, 160) || `${brand.name}: категорії та товари у каталозі ${SITE_NAME}.`;
  const canonical = absolute(path, origin);
  const count = Number(bootstrap.brandCounts?.[brand.id] ?? 0) || 0;
  // The first card is only mounted after bootstrap, filters and the listing resolve.
  // Reuse the server's local image on the default view, never on a different page or filter.
  const firstImage = products[0]?.image || products[0]?.images?.[0];
  const body = `<section class="ssr-page"><div class="container">${crumbsMarkup(crumbs)}
<h1>${escapeHtml(brand.name)}</h1>
<p>${escapeHtml(description)}</p>
${listingMarkup(products)}
</div></section>`;
  return {
    title: snippetTitle(clean(brand.seo?.title) || `${brand.name} — товари та категорії | ${SITE_NAME}`),
    description,
    canonical,
    robots: filtered || count === 0 ? "noindex,follow" : "index,follow",
    ogType: "website",
    image: brand.logo ? absolute(`/${String(brand.logo).replace(/^\/+/, "")}`, origin) : "",
    schemas: { "schema-breadcrumbs": breadcrumbSchema(crumbs, origin), "schema-collection": collectionSchema(canonical, brand.name, description, products, origin) },
    firstCardImage: !filtered && typeof firstImage === "string" && firstImage.startsWith("/assets/products/") ? firstImage : "",
    body
  };
}

// Puts the rendered page into a shell (product.html, catalog.html, brand.html). Unknown shells stay untouched.
export function applyToShell(shell, page) {
  const tag = (attribute, name, content) => `<meta ${attribute}="${name}" content="${escapeHtml(content)}">`;
  const attribute = (markup, name) => {
    for (const [, key, quoted, singleQuoted, unquoted] of markup.matchAll(/\s+([^\s"'<>/=]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g)) {
      if (key.toLowerCase() === name) return (quoted ?? singleQuoted ?? unquoted).trim().toLowerCase();
    }
    return "";
  };
  // Derive the company fallback from this page's origin, never from a previous page's product image.
  const image = absolute(page.image || "/assets/og-image.jpg", page.canonical);
  const imageSize = page.imageSize || (!page.image ? { width: 1200, height: 630 } : null);
  const head = [
    `<title>${escapeHtml(page.title)}</title>`,
    tag("name", "description", page.description),
    `<link rel="canonical" href="${escapeHtml(page.canonical)}">`,
    tag("name", "robots", page.robots),
    tag("property", "og:site_name", SITE_NAME),
    tag("property", "og:locale", "uk_UA"),
    tag("property", "og:type", page.ogType),
    tag("property", "og:title", page.title),
    tag("property", "og:description", page.description),
    tag("property", "og:url", page.canonical),
    tag("property", "og:image", image),
    ...(imageSize ? [tag("property", "og:image:width", imageSize.width), tag("property", "og:image:height", imageSize.height)] : []),
    tag("name", "twitter:card", image ? "summary_large_image" : "summary"),
    tag("name", "twitter:title", page.title),
    tag("name", "twitter:description", page.description),
    tag("name", "twitter:image", image),
    page.firstCardImage && '<link rel="preload" as="image" data-first-card href="' + escapeHtml(page.firstCardImage) + '">',
    schemaMarkup("schema-organization", organizationSchema(new URL(page.canonical).origin)),
    ...Object.entries(page.schemas).map(([id, data]) => schemaMarkup(id, data)),
    ...(page.postData ? [`<script type="application/json" id="ssr-post-data">${jsonForScript(page.postData)}</script>`] : []),
    ...(shell.includes(FIRST_PAINT_STYLE) ? [] : [FIRST_PAINT_STYLE])
  ].filter(Boolean).join("");
  return shell
    .replace(/<head\b([^>]*)>([\s\S]*?)<\/head>/i, (match, attributes, content) => {
      const retained = content
        .replace(/<title\b[^>]*>[\s\S]*?<\/title>/gi, "")
        .replace(/<(?:meta|link)\b(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi, markup => {
          const name = attribute(markup, "name");
          return /^(?:description|robots)$/.test(name) || /^(?:og|twitter):/.test(name)
            || /^(?:og|twitter):/.test(attribute(markup, "property"))
            || attribute(markup, "rel") === "canonical" || /^<link\b[^>]*\sdata-first-card\b/i.test(markup) ? "" : markup;
        })
        .replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/gi, (markup, opening) => {
          const id = attribute(opening, "id");
          return id.startsWith("schema-") || id === "ssr-post-data" ? "" : markup;
        });
      const owner = /\bdata-seo-rendered\b/.test(attributes) ? "" : " data-seo-rendered";
      return `<head${attributes}${owner}>${retained}${head}</head>`;
    })
    .replace(/<script type="application\/json" id="ssr-(?:first-listing|category-guide)">[\s\S]*?<\/script>/g, "")
    .replace(/<\/body>/i, () => {
      const data = (id, value) => value ? '<script type="application/json" id="' + id + '">' + jsonForScript(value) + '</script>' : "";
      return data("ssr-category-guide", page.guide) + data("ssr-first-listing", page.firstListing) + "</body>";
    })
    .replace(/<div data-page-root><\/div>/, () => `<div data-page-root data-prerendered>${page.body}</div>`)
    // A framed shell (scripts/prerender-company-pages.mjs) takes the content at its slot inside <main>.
    .replace(/<div data-page-root data-page-frame>([\s\S]*?)<!--first-paint-->(?:<!--catalog-index-->[\s\S]*?<!--\/catalog-index-->)?/, (match, frame) => {
      const slot = '<div class="container page-frame"';
      const intro = frame.includes(slot) && page.firstIntro ? page.firstIntro : "";
      const visible = intro ? frame.replace(slot, () => intro + slot) : frame;
      return `<div data-page-root data-prerendered data-page-frame>${visible}${page.body.slice(intro.length)}`;
    });
}

// Only the public read RPCs and the static frame used by this renderer are safe
// to repeat. Bound the second attempt and keep explicit 4xx and 5xx responses intact.
async function readPageResource(label, read) {
  // Public listing queries have an 8 s database deadline. A cold query can take
  // longer than the old 4 s client timeout. Avoid racing it with another scan.
  const timeout = label === "get_catalog_products" ? 8500 : REQUEST_TIMEOUT_MS;
  try {
    return await read(AbortSignal.timeout(timeout));
  } catch (error) {
    if (error?.name !== "TimeoutError" && !(error instanceof TypeError && error.cause?.code)) throw error;
    try {
      return await read(AbortSignal.timeout(2500));
    } catch (second) {
      throw new Error(`${label}: ${second.message} after retry`, { cause: second });
    }
  }
}

function createCatalogApi({ url, key, fetchImpl }) {
  return function rpc(name, body = {}) {
    return readPageResource(name, async signal => {
      const response = await fetchImpl(`${url}/rest/v1/rpc/${name}`, {
        method: "POST",
        headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal
      });
      if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
      return response.json();
    });
  };
}

// Kept between invocations of the same function instance.
const memory = { bootstrap: null, bootstrapAt: 0, bootstrapRequest: null, shells: new Map(), visibleCatalogs: new Map() };

export function resetMemory() {
  memory.bootstrap = null;
  memory.bootstrapAt = 0;
  memory.bootstrapRequest = null;
  memory.shells.clear();
  memory.visibleCatalogs.clear();
}

async function loadBootstrap(rpc, now) {
  if (memory.bootstrap && now - memory.bootstrapAt < BOOTSTRAP_TTL_MS) return memory.bootstrap;
  if (memory.bootstrapRequest) return memory.bootstrapRequest;
  // Fluid instances can serve simultaneous misses. Share the metadata read rather than asking the database
  // for the same bootstrap once per page; a rejected request must not poison subsequent invocations.
  const request = Promise.resolve().then(() => rpc("get_catalog_bootstrap")).then(bootstrap => {
    if (!Array.isArray(bootstrap?.categories)) throw new Error("get_catalog_bootstrap returned no release");
    memory.bootstrap = bootstrap;
    memory.bootstrapAt = now;
    return bootstrap;
  }).finally(() => {
    if (memory.bootstrapRequest === request) memory.bootstrapRequest = null;
  });
  memory.bootstrapRequest = request;
  return request;
}

function normalizePublicProductIds(values) {
  if (!Array.isArray(values)) return null;
  return [...new Set(values.map(String).map(value => value.trim()).filter(Boolean))].slice(0, 96);
}

function normalizePublicBrandIds(values) {
  if (!Array.isArray(values)) return null;
  return [...new Set(values.map(String).map(value => value.trim()).filter(Boolean))];
}

function normalizePublicBrandCategoryScopes(values) {
  if (!Array.isArray(values)) return null;
  const byBrand = new Map();
  for (const value of values) {
    const brandId = String(value?.brandId || "").trim();
    const categoryIds = normalizePublicBrandIds(value?.categoryIds) || [];
    if (!brandId || !categoryIds.length) continue;
    const categories = byBrand.get(brandId) || new Set();
    for (const categoryId of categoryIds) categories.add(categoryId);
    byBrand.set(brandId, categories);
  }
  return [...byBrand].map(([brandId, categories]) => ({ brandId, categoryIds: [...categories] }));
}

function publicPolicy(publicProductIds, publicBrandIds, publicBrandCategoryScopes) {
  const ids = normalizePublicProductIds(publicProductIds);
  const brands = normalizePublicBrandIds(publicBrandIds);
  const scopes = normalizePublicBrandCategoryScopes(publicBrandCategoryScopes);
  if (ids === null && brands === null && scopes === null) return null;
  const idSet = new Set(ids || []);
  const brandSet = new Set(brands || []);
  const categoriesByBrand = new Map((scopes || []).map(scope => [scope.brandId, new Set(scope.categoryIds)]));
  return {
    ids: ids || [],
    brands: brands || [],
    scopes: scopes || [],
    allows: product => Boolean(product && !isRehauAssembly(product) && (idSet.has(product.id)
      || brandSet.has(product.brandId)
      || categoriesByBrand.get(product.brandId)?.has(product.primaryCategoryId)))
  };
}

async function visibleCatalog(rpc, bootstrap, publicProductIds, publicBrandIds, publicBrandCategoryScopes) {
  const policy = publicPolicy(publicProductIds, publicBrandIds, publicBrandCategoryScopes);
  if (!policy) return null;
  const expected = [policy.ids, policy.brands, policy.scopes.map(scope => [scope.brandId, scope.categoryIds])];
  if (JSON.stringify(bootstrap.storefrontScope) === JSON.stringify(expected)) return null;
  const cacheKey = `${bootstrap.version || "unversioned"}:products:${policy.ids.join(",")};brands:${policy.brands.join(",")};brand-categories:${JSON.stringify(policy.scopes)}`;
  if (memory.visibleCatalogs.has(cacheKey)) return memory.visibleCatalogs.get(cacheKey);
  const request = (async () => {
    const groups = [];
    if (policy.ids.length) {
      const listing = await rpc("get_catalog_products", { product_ids: policy.ids, page_number: 1, page_size: policy.ids.length });
      groups.push(listing?.products || []);
    }
    if (policy.brands.length) {
      const products = [];
      for (let page = 1; page <= 400; page += 1) {
        const listing = await rpc("get_catalog_products", { brand_ids: policy.brands, page_number: page, page_size: 96 });
        if (!Array.isArray(listing?.products)) throw new Error(`get_catalog_products page ${page}: invalid products`);
        products.push(...listing.products);
        if (listing.hasMore !== true) break;
        if (page === 400) throw new Error("Public brand catalogue exceeded 400 pages");
      }
      groups.push(products);
    }
    if (policy.scopes.length) {
      const scopedGroups = await Promise.all(policy.scopes.map(async scope => {
        const products = [];
        for (let page = 1; page <= 400; page += 1) {
          const listing = await rpc("get_catalog_products", { brand_ids: [scope.brandId], category_ids: scope.categoryIds, page_number: page, page_size: 96 });
          if (!Array.isArray(listing?.products)) throw new Error(`get_catalog_products ${scope.brandId} page ${page}: invalid products`);
          products.push(...listing.products);
          if (listing.hasMore !== true) return products;
        }
        throw new Error(`Public brand/category catalogue ${scope.brandId} exceeded 400 pages`);
      }));
      groups.push(...scopedGroups);
    }
    const byId = new Map();
    for (const product of groups.flat()) if (policy.allows(product)) byId.set(product.id, product);
    const products = [...byId.values()];
  const categoryCounts = {};
  const categoriesById = new Map((bootstrap.categories || []).map(category => [category.id, category]));
  for (const product of products) {
    const seen = new Set();
    for (let id = product.primaryCategoryId; id && !seen.has(id); id = categoriesById.get(id)?.parentId) {
      seen.add(id);
      categoryCounts[id] = (categoryCounts[id] || 0) + 1;
    }
  }
  const brandCounts = {};
  for (const product of products) if (product.brandId) brandCounts[product.brandId] = (brandCounts[product.brandId] || 0) + 1;
    return { products, bootstrap: { ...bootstrap, totalProducts: products.length, categoryCounts, brandCounts } };
  })().catch(error => {
    memory.visibleCatalogs.delete(cacheKey);
    throw error;
  });
  memory.visibleCatalogs.set(cacheKey, request);
  return request;
}

function productsInCategory(products, categories, categoryId) {
  const descendants = new Set([categoryId]);
  for (let changed = true; changed;) {
    changed = false;
    for (const category of categories || []) {
      if (descendants.has(category.parentId) && !descendants.has(category.id)) {
        descendants.add(category.id);
        changed = true;
      }
    }
  }
  return products.filter(product => descendants.has(product.primaryCategoryId));
}

async function loadShell(path, requestOrigin, fetchImpl, now) {
  const cached = memory.shells.get(path);
  if (cached && now - cached.at < SHELL_TTL_MS) return cached.html;
  const html = await readPageResource(path, async signal => {
    const response = await fetchImpl(`${requestOrigin}${path}`, { redirect: "follow", signal });
    // 404.html is itself served with 404.
    if (!response.ok && path !== "/404.html") throw new Error(`${path}: HTTP ${response.status}`);
    return response.text();
  });
  // An empty root or an unfilled frame proves this is the static shell, not a page this function already rendered.
  if (!html.includes("<div data-page-root></div>") && !html.includes("<div data-page-root data-page-frame>")) throw new Error(`${path}: not an empty page shell`);
  memory.shells.set(path, { html, at: now });
  return html;
}

const single = value => Array.isArray(value) ? value.join("/") : String(value ?? "");
const SHELL_BY_KIND = { product: "/product", catalog: "/catalog", brand: "/brand", post: "/post" };

function requestedBrandIds(search) {
  return [...new Set(new URLSearchParams(search).getAll("brand").flatMap(value => value.split(","))
    .filter(value => /^[a-z0-9_-]{1,80}$/i.test(value)))].slice(0, 48);
}

function safeDecode(value) {
  try { return decodeURIComponent(value); } catch { return value; }
}

// Decides what a request gets. Pure of the HTTP response, so tests drive it directly.
export async function resolvePage({ kind, slug, id, path, postKind, legacyPath = false, legacySection, legacyType, search = "", rpc, origin, now = Date.now(), allowedProductIds = null, allowedBrandIds = null, allowedBrandCategoryScopes = null }) {
  const filtered = hasFilterParams(search);
  const allowedIds = normalizePublicProductIds(allowedProductIds);
  const allowedBrands = normalizePublicBrandIds(allowedBrandIds);
  const allowedScopes = normalizePublicBrandCategoryScopes(allowedBrandCategoryScopes);
  const policy = publicPolicy(allowedIds, allowedBrands, allowedScopes);
  if (kind === "post") {
    const requested = safeDecode(single(slug));
    const value = requested.toLowerCase();
    if (!["article", "case"].includes(postKind) || !isPostSlug(value)) return { missing: true };
    const post = await rpc("get_site_post", { post_kind: postKind, post_slug: value });
    if (!post || post.kind !== postKind || post.slug !== value) return { missing: true };
    const page = renderPostPage({ post, origin, crumbsMarkup, breadcrumbSchema });
    if (requested !== value) return { redirect: `${new URL(page.canonical).pathname}${search}` };
    return { page };
  }
  if (kind === "product") {
    if (policy && policy.ids.length === 0 && policy.brands.length === 0 && policy.scopes.length === 0) return { missing: true };
    const legacyId = single(id);
    const value = safeDecode(single(slug));
    // These reads do not depend on each other. Still decide missing products/legacy redirects from the
    // product response alone: unavailable metadata must not turn an unknown product into a 200 fallback.
    const bootstrapRequest = value || legacyId ? loadBootstrap(rpc, now) : null;
    bootstrapRequest?.catch(() => {});
    let result = legacyId ? await rpc("get_catalog_product", { legacy_id: legacyId }) : null;
    if (!legacyId && value) {
      result = await rpc("get_catalog_product_by_slug", { product_slug: value.toLowerCase() });
      // /product/<legacy id> from old links: the id keeps its case, so ask with the original spelling.
      if (!result?.product) result = await rpc("get_catalog_product", { legacy_id: value });
    }
    if (!result?.product) return { missing: true };
    const product = result.product;
    if (policy && !policy.allows(product)) return { missing: true };
    if (product.slug && (legacyId || legacyPath || product.slug !== value)) {
      return { redirect: `/product/${encodeURIComponent(product.slug)}${search}` };
    }
    if (!product.slug && !legacyId) {
      return { redirect: `/product?id=${encodeURIComponent(product.id)}${search ? `&${search.slice(1)}` : ""}` };
    }
    const bootstrap = await bootstrapRequest;
    const relatedProducts = (result.relatedProducts || []).filter(item => !policy || policy.allows(item));
    return { page: renderProduct({ product, relatedProducts, bootstrap, origin }) };
  }
  if (kind === "catalog") {
    const parts = single(path).split("/").filter(Boolean);
    const segments = parts.map(safeDecode);
    if ((!segments.length && !legacySection) || segments[0]?.startsWith(":")) return { missing: true };
    const bootstrap = await loadBootstrap(rpc, now);
    const taxonomy = createTaxonomy(bootstrap.categories);
    const normalized = segments.join("/").replace(/\.html$/i, "");
    const category = taxonomy.resolve(normalized.split("/"));
    if (!category || legacySection || legacyType) {
      const aliasId = (legacySection && legacyCatalogRouting.legacyQuerySections[legacySection])
        || (legacyType && sourceMappings.categoryMappings.ecosoft[legacyType]?.categoryId)
        || legacyCatalogRouting.legacyCategoryPaths[`/catalog/${normalized}`];
      const historicalWaterSlug = /^water-supply\/water-treatment\/([^/]+)$/.exec(normalized)?.[1];
      const alias = taxonomy.byId.get(aliasId) || (historicalWaterSlug && bootstrap.categories.find(item =>
        (item.slug === historicalWaterSlug || item.id === historicalWaterSlug) && taxonomy.chain(item).some(node => node.id === "water-treatment")));
      if (alias?.visibility === "service") return { redirect: `/service-center${search}` };
      const target = alias && taxonomy.pathOf(alias);
      return target && taxonomy.resolve(target.slice("/catalog/".length).split("/").map(safeDecode))
        ? { redirect: `${target}${search}` }
        : { missing: true };
    }
    if (legacyPath || normalized !== segments.join("/")) return { redirect: `${taxonomy.pathOf(category)}${search}` };
    const visible = await visibleCatalog(rpc, bootstrap, allowedIds, allowedBrands, allowedScopes);
    if (visible) {
      const brands = requestedBrandIds(search);
      const matching = productsInCategory(visible.products, bootstrap.categories, category.id)
        .filter(item => !brands.length || brands.includes(item.brandId));
      const products = sortStorefrontProducts(matching, { scopeCategory: category.id, brandIds: brands }).slice(0, LISTING_SIZE);
      const minimumPricing = matching.map(product => product.pricing).filter(pricing => Number(pricing?.amount) > 0).sort((left, right) => left.amount - right.amount)[0];
      return { page: renderCategory({ category, products, minimumPricing, total: matching.length, bootstrap: visible.bootstrap, origin, filtered }) };
    }
    const brands = requestedBrandIds(search);
    const scope = { scope_category: category.id, ...(brands.length ? { brand_ids: brands } : {}) };
    const needsMinimum = !filtered && (categoryEditorial.landings[category.id] || (category.seo?.title || category.metaTitle || "").includes("{min}"));
    const [listing, lowest] = await Promise.all([
      rpc("get_catalog_products", { ...scope, page_size: LISTING_SIZE }),
      needsMinimum ? rpc("get_catalog_products", { ...scope, page_size: 1, sort_mode: "price-asc", minimum_price: 0.01 }).catch(() => null) : null
    ]);
    const page = renderCategory({ category, products: listing?.products || [], minimumPricing: lowest?.products?.[0]?.pricing, total: listing?.total || 0, bootstrap, origin, filtered });
    if (!filtered && listing?.version) page.firstListing = { category: category.id, listing };
    return { page };
  }
  if (kind === "brand") {
    const value = safeDecode(single(slug));
    const bootstrap = await loadBootstrap(rpc, now);
    const brand = (bootstrap.brands || []).find(item => item.id === value);
    if (!brand) return { missing: true };
    if (legacyPath) return { redirect: `/brands/${encodeURIComponent(brand.id)}${search}` };
    const visible = await visibleCatalog(rpc, bootstrap, allowedIds, allowedBrands, allowedScopes);
    if (visible) {
      const matching = visible.products.filter(product => product.brandId === brand.id);
      const products = sortStorefrontProducts(matching, { scopeBrand: brand.id }).slice(0, LISTING_SIZE);
      return { page: renderBrand({ brand, products, bootstrap: visible.bootstrap, origin, filtered }) };
    }
    const listing = await rpc("get_catalog_products", { scope_brand: brand.id, page_size: LISTING_SIZE });
    const page = renderBrand({ brand, products: listing?.products || [], bootstrap, origin, filtered });
    if (!filtered && listing?.version) page.firstListing = { brand: brand.id, listing };
    return { page };
  }
  return { missing: true };
}

export default async function handler(req, res, { fetchImpl = fetch, env = process.env } = {}) {
  const { kind, slug, id, path, postKind, legacyPath, legacySection, legacyType } = req.query || {};
  const send = (status, cache, html) => {
    res.statusCode = status;
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    res.setHeader("Cache-Control", cache);
    res.end(html);
  };
  const requestUrl = new URL(req.url || "/", "https://internal.invalid");
  requestUrl.searchParams.delete("kind");
  requestUrl.searchParams.delete("slug");
  requestUrl.searchParams.delete("path");
  requestUrl.searchParams.delete("postKind");
  requestUrl.searchParams.delete("legacyPath");
  requestUrl.searchParams.delete("legacyId");
  requestUrl.searchParams.delete("legacyBrand");
  requestUrl.searchParams.delete("legacySection");
  requestUrl.searchParams.delete("legacyType");
  if (legacySection) requestUrl.searchParams.delete("category");
  if (legacyType) requestUrl.searchParams.delete("type");
  if (kind === "product" && id) requestUrl.searchParams.delete("id");
  const search = requestUrl.search;
  const host = req.headers?.["x-forwarded-host"] || req.headers?.host;
  const requestOrigin = `https://${String(host).split(",")[0].trim()}`;
  const now = Date.now();
  const shellPath = Object.hasOwn(SHELL_BY_KIND, kind) ? SHELL_BY_KIND[kind] : null;
  let shellRequest = null;

  try {
    const url = env.SUPABASE_URL;
    const key = env.SUPABASE_PUBLISHABLE_KEY;
    if (!shellPath || !url || !key) throw new Error("catalogue API is not configured");
    const rpc = createCatalogApi({ url, key, fetchImpl });
    // The static frame is independent of catalogue reads. Start its fetch now instead of adding another
    // network round trip after the product/listing is ready. Redirects and 404s still choose their own shell.
    shellRequest = loadShell(shellPath, requestOrigin, fetchImpl, now);
    shellRequest.catch(() => {});
    const result = await resolvePage({ kind, slug, id, path, postKind, legacyPath: legacyPath === "1", legacySection, legacyType, search, rpc, origin: resolveSiteOrigin(env), now, allowedProductIds: PUBLIC_PRODUCT_IDS, allowedBrandIds: PUBLIC_BRAND_IDS, allowedBrandCategoryScopes: PUBLIC_BRAND_CATEGORY_SCOPES });
    if (result.redirect) {
      res.statusCode = 301;
      res.setHeader("Location", result.redirect);
      res.setHeader("Cache-Control", CACHE_PAGE);
      res.end();
      return;
    }
    if (result.missing) {
      send(404, CACHE_MISSING, await loadShell("/404.html", requestOrigin, fetchImpl, now));
      return;
    }
    const shell = await shellRequest;
    send(200, CACHE_PAGE, applyToShell(shell, result.page));
  } catch (error) {
    console.error("seo-page:", error?.message || error);
    try {
      const retryShell = () => loadShell(shellPath || SHELL_BY_KIND.catalog, requestOrigin, fetchImpl, now);
      res.setHeader("Retry-After", "60");
      send(503, CACHE_FALLBACK, await (shellRequest ? shellRequest.catch(retryShell) : retryShell()));
    } catch {
      send(503, "no-store", `<!doctype html><html lang="uk"><meta charset="utf-8"><title>${SITE_NAME}</title><p>Сторінка тимчасово недоступна. Оновіть її за хвилину.</p></html>`);
    }
  }
}
