import { CatalogDataSource, normalizeScopedQuery } from "./data-source.mjs";
import { isRehauAssembly } from "./rehau-storefront.mjs";
import { sortStorefrontProducts } from "./storefront-order.mjs";

const EMPTY_PRODUCTS = Object.freeze([]);
const MAX_PUBLIC_PRODUCTS = 96;
const PUBLIC_PAGE_SIZE = 96;
const MAX_PUBLIC_PAGES = 400;

export class PublicVisibilityCatalogDataSource extends CatalogDataSource {
  #source;
  #ids;
  #idSet;
  #brandIds;
  #brandIdSet;
  #brandCategoryScopes;
  #categoriesByBrand;
  #cardsPromise = null;

  constructor(options = {}) {
    super();
    if (!options.source) throw new TypeError("PublicVisibilityCatalogDataSource requires a source");
    this.#source = options.source;
    this.#ids = normalizeIds(options.productIds);
    if (this.#ids.length > MAX_PUBLIC_PRODUCTS) {
      throw new RangeError(`The public product allowlist supports at most ${MAX_PUBLIC_PRODUCTS} products`);
    }
    this.#idSet = new Set(this.#ids);
    this.#brandIds = normalizeIds(options.brandIds);
    this.#brandIdSet = new Set(this.#brandIds);
    this.#brandCategoryScopes = normalizeBrandCategoryScopes(options.brandCategoryScopes);
    this.#categoriesByBrand = new Map(this.#brandCategoryScopes.map(scope => [scope.brandId, new Set(scope.categoryIds)]));
  }

  get lastMetrics() { return this.#source.lastMetrics || null; }
  get publicProductIds() { return Object.freeze([...this.#ids]); }
  get publicBrandIds() { return Object.freeze([...this.#brandIds]); }
  get publicBrandCategoryScopes() { return this.#brandCategoryScopes; }

  matchesStorefront(bootstrap) {
    return JSON.stringify(bootstrap?.storefrontScope) === JSON.stringify([
      this.#ids, this.#brandIds, this.#brandCategoryScopes.map(scope => [scope.brandId, scope.categoryIds])
    ]);
  }

  clearCache() {
    this.#cardsPromise = null;
    this.#source.clearCache?.();
  }

  async getCatalogVersion(options = {}) {
    return this.#source.getCatalogVersion(options);
  }

  async loadBootstrap(options = {}) {
    const bootstrap = await this.#source.loadBootstrap(options);
    if (this.matchesStorefront(bootstrap)) return bootstrap;
    return visibleBootstrap(bootstrap, await this.#loadCards(options));
  }

  async listProducts(query = {}, options = {}) {
    const normalized = normalizeScopedQuery(query);
    if (!this.#hasPolicyEntries()) return emptyListing(normalized);
    const [bootstrap, cards] = await Promise.all([
      this.#source.loadBootstrap(options),
      this.#loadCards(options)
    ]);
    const descendants = categoryDescendants(bootstrap.categories || [], normalized.scopeCategory);
    let products = cards.filter(product => (!descendants || descendants.has(product.primaryCategoryId))
      && (!normalized.scopeBrand || product.brandId === normalized.scopeBrand)
      && matchesProduct(product, normalized));
    if (normalized.productIds.length) {
      const requested = new Set(normalized.productIds);
      products = products.filter(product => requested.has(product.id));
    }
    if (normalized.sort !== "default") products.sort(priceComparator(normalized.sort));
    else sortStorefrontProducts(products, normalized);
    const total = products.length;
    const start = (normalized.page - 1) * normalized.pageSize;
    return Object.freeze({
      version: bootstrap.version || null,
      total,
      page: normalized.page,
      pageSize: normalized.pageSize,
      hasMore: start + normalized.pageSize < total,
      products: Object.freeze(products.slice(start, start + normalized.pageSize))
    });
  }

  async loadFacets(query = {}, options = {}) {
    const [bootstrap, cards] = await Promise.all([
      this.#source.loadBootstrap(options),
      this.#loadCards(options)
    ]);
    return facetsFromCards(bootstrap, cards, query);
  }

  async getProductById(legacyId, options = {}) {
    const id = String(legacyId || "").trim();
    if (!id || !this.#hasPolicyEntries()) return null;
    const result = await this.#source.getProductById(id, options);
    return filterProductResult(result, product => this.#isAllowed(product));
  }

  async getProductBySlug(slug, options = {}) {
    if (!this.#hasPolicyEntries()) return null;
    const result = await this.#source.getProductBySlug(slug, options);
    return filterProductResult(result, product => this.#isAllowed(product));
  }

  async getProductsByIds(legacyIds = [], options = {}) {
    if (!this.#hasPolicyEntries()) return Object.freeze({ version: null, total: 0, products: EMPTY_PRODUCTS });
    const ids = normalizeIds(legacyIds).slice(0, MAX_PUBLIC_PRODUCTS);
    if (!ids.length) return Object.freeze({ version: null, total: 0, products: EMPTY_PRODUCTS });
    const result = await this.#source.getProductsByIds(ids, options);
    const products = Object.freeze((result?.products || []).filter(product => this.#isAllowed(product)));
    return Object.freeze({ ...result, total: products.length, products });
  }

  async search(query, options = {}) {
    const text = normalizeText(query);
    const cards = await this.#loadCards(options);
    if (text.length < 2 || !cards.length) return emptySearch(query);
    const bootstrap = await this.#source.loadBootstrap(options);
    const tokens = text.split(/\s+/).filter(Boolean);
    const matching = cards.filter(product => {
      const brand = bootstrap.brands?.find(item => item.id === product.brandId)?.name || product.brandId;
      const category = bootstrap.categories?.find(item => item.id === product.primaryCategoryId)?.title || product.primaryCategoryId;
      const haystack = normalizeText(`${product.title} ${product.shortTitle || ""} ${product.sku || ""} ${product.model || ""} ${brand || ""} ${category || ""} ${product.seriesId || ""}`);
      return tokens.every(token => haystack.includes(token));
    });
    const productLimit = bounded(options.productLimit, 12, 48);
    const products = Object.freeze(matching.slice(0, productLimit));
    const categoryCounts = countBy(matching, product => product.primaryCategoryId);
    const brandCounts = countBy(matching, product => product.brandId);
    const entityMatches = (items, label, counts, limit) => Object.freeze(items
      .filter(item => counts[item.id] && normalizeText(label(item)).includes(text))
      .slice(0, limit)
      .map(entity => Object.freeze({ entity, score: 1, count: counts[entity.id] })));
    return Object.freeze({
      version: bootstrap.version || null,
      query: String(query || ""),
      totalProducts: matching.length,
      products,
      productHits: Object.freeze(products.map(product => Object.freeze({ product, score: 1 }))),
      categories: entityMatches(bootstrap.categories || [], item => `${item.title} ${item.shortTitle || ""}`, categoryCounts, bounded(options.categoryLimit, 6, 12)),
      brands: entityMatches(bootstrap.brands || [], item => item.name, brandCounts, bounded(options.brandLimit, 6, 12)),
      series: EMPTY_PRODUCTS
    });
  }

  async getCollection(id, options = {}) {
    const collectionId = String(id || "").trim();
    if (!collectionId) throw new TypeError("A collection ID is required");
    const [bootstrap, cards] = await Promise.all([
      this.#source.loadBootstrap(options),
      this.#loadCards(options)
    ]);
    const collection = (bootstrap.collections || []).find(item => item.id === collectionId)
      || Object.freeze({ id: collectionId, slug: collectionId, title: collectionId });
    return Object.freeze({
      version: bootstrap.version || null,
      collection,
      products: Object.freeze(cards.filter(product => (product.collections || []).includes(collectionId)))
    });
  }

  async loadCatalogSnapshot(options = {}) {
    const snapshot = await this.#source.loadCatalogSnapshot(options);
    const products = Object.freeze((snapshot.products || []).filter(product => this.#isAllowed(product)));
    return Object.freeze({ ...snapshot, products, totalProducts: products.length });
  }

  #hasPolicyEntries() {
    return this.#ids.length > 0 || this.#brandIds.length > 0 || this.#brandCategoryScopes.length > 0;
  }

  #isAllowed(product) {
    return Boolean(product && !isRehauAssembly(product) && (this.#idSet.has(product.id)
      || this.#brandIdSet.has(product.brandId)
      || this.#categoriesByBrand.get(product.brandId)?.has(product.primaryCategoryId)));
  }

  async #loadCards(options = {}) {
    if (!this.#hasPolicyEntries()) return EMPTY_PRODUCTS;
    if (!this.#cardsPromise || options.force) {
      this.#cardsPromise = Promise.all([
        this.#ids.length ? this.#source.getProductsByIds(this.#ids, options).then(result => result?.products || []) : EMPTY_PRODUCTS,
        this.#brandIds.length ? this.#loadBrandCards(this.#brandIds, null, options) : EMPTY_PRODUCTS,
        ...this.#brandCategoryScopes.map(scope => this.#loadBrandCards([scope.brandId], scope.categoryIds, options))
      ]).then(groups => {
        const products = new Map();
        for (const product of groups.flat()) if (this.#isAllowed(product)) products.set(product.id, product);
        return Object.freeze([...products.values()]);
      }).catch(error => {
        this.#cardsPromise = null;
        throw error;
      });
    }
    return this.#cardsPromise;
  }

  async #loadBrandCards(brandIds, categoryIds, options) {
    const products = [];
    const seen = new Set();
    for (let page = 1; page <= MAX_PUBLIC_PAGES; page += 1) {
      const result = await this.#source.listProducts({ brandIds, categoryIds: categoryIds || [], page, pageSize: PUBLIC_PAGE_SIZE }, options);
      if (!Array.isArray(result?.products) || typeof result.hasMore !== "boolean") {
        throw new Error(`Public brand catalogue page ${page} is invalid`);
      }
      for (const product of result.products) {
        if (seen.has(product.id)) throw new Error(`Public brand catalogue returned duplicate product ${product.id}`);
        seen.add(product.id);
        products.push(product);
      }
      if (!result.hasMore) return products;
    }
    throw new Error(`Public brand catalogue exceeded ${MAX_PUBLIC_PAGES} pages`);
  }
}

function normalizeIds(values) {
  return [...new Set((Array.isArray(values) ? values : []).map(String).map(value => value.trim()).filter(Boolean))];
}

function normalizeBrandCategoryScopes(values) {
  const byBrand = new Map();
  for (const value of Array.isArray(values) ? values : []) {
    const brandId = String(value?.brandId || "").trim();
    const categoryIds = normalizeIds(value?.categoryIds);
    if (!brandId || !categoryIds.length) continue;
    const categories = byBrand.get(brandId) || new Set();
    for (const categoryId of categoryIds) categories.add(categoryId);
    byBrand.set(brandId, categories);
  }
  return Object.freeze([...byBrand].map(([brandId, categories]) => Object.freeze({
    brandId,
    categoryIds: Object.freeze([...categories])
  })));
}

function emptyListing(query) {
  return Object.freeze({ version: null, total: 0, page: query.page, pageSize: query.pageSize, hasMore: false, products: EMPTY_PRODUCTS });
}

function emptySearch(query) {
  return Object.freeze({ version: null, query: String(query || ""), totalProducts: 0, products: EMPTY_PRODUCTS, productHits: EMPTY_PRODUCTS, categories: EMPTY_PRODUCTS, brands: EMPTY_PRODUCTS, series: EMPTY_PRODUCTS });
}

function filterProductResult(result, allowed) {
  if (!result?.product || !allowed(result.product)) return null;
  return Object.freeze({ ...result, relatedProducts: Object.freeze((result.relatedProducts || []).filter(allowed)) });
}

function visibleBootstrap(bootstrap, products) {
  const categories = bootstrap.categories || EMPTY_PRODUCTS;
  const byId = new Map(categories.map(category => [category.id, category]));
  const categoryCounts = {};
  for (const product of products) {
    const seen = new Set();
    for (let id = product.primaryCategoryId; id && !seen.has(id); id = byId.get(id)?.parentId) {
      seen.add(id);
      categoryCounts[id] = (categoryCounts[id] || 0) + 1;
    }
  }
  const brandCounts = countBy(products, product => product.brandId);
  const collectionCounts = countBy(products.flatMap(product => product.collections || []), value => value);
  const collections = Object.freeze((bootstrap.collections || []).map(collection => Object.freeze({ ...collection, count: collectionCounts[collection.id] || 0 })));
  return Object.freeze({ ...bootstrap, totalProducts: products.length, categoryCounts: Object.freeze(categoryCounts), brandCounts: Object.freeze(brandCounts), collections });
}

function facetsFromCards(bootstrap, cards, query) {
  const normalized = normalizeScopedQuery(query);
  const categories = bootstrap.categories || [];
  const descendants = categoryDescendants(categories, normalized.scopeCategory);
  const scoped = cards.filter(product => (!descendants || descendants.has(product.primaryCategoryId))
    && (!normalized.scopeBrand || product.brandId === normalized.scopeBrand));
  const counts = (key, omit) => countBy(scoped.filter(product => matchesProduct(product, normalized, omit)), product => productValue(product, key));
  const technicalCounts = {};
  const technicalRanges = {};
  const categoryIds = new Set(scoped.map(product => product.primaryCategoryId));
  const attributeDefinitions = bootstrap.attributeDefinitions || {};
  const allowedFacets = [...new Set(categories
    .filter(category => categoryIds.has(category.id))
    .flatMap(category => category.facetIds || []))]
    .filter(id => attributeDefinitions[id]?.filterable)
    .sort((left, right) => (attributeDefinitions[left]?.rank || 999) - (attributeDefinitions[right]?.rank || 999));
  for (const id of [...new Set([...allowedFacets, ...Object.keys(normalized.technicalFilters)])]) {
    const values = counts(id, id);
    if (Object.keys(values).filter(value => value !== "").length >= 2 || normalized.technicalFilters[id]) technicalCounts[id] = values;
    if (attributeDefinitions[id]?.type === "number") {
      const numeric = scoped.filter(product => matchesProduct(product, normalized, id))
        .map(product => Number(productValue(product, id))).filter(Number.isFinite);
      if (numeric.length) technicalRanges[id] = Object.freeze({ min: Math.min(...numeric), max: Math.max(...numeric) });
    }
    if (Object.keys(technicalCounts).length >= 9) break;
  }
  const priced = scoped.filter(product => matchesProduct(product, normalized, "price")).map(product => product.pricing?.amount).filter(amount => Number.isFinite(amount) && amount > 0);
  return Object.freeze({
    version: bootstrap.version || null,
    total: scoped.filter(product => matchesProduct(product, normalized)).length,
    brandCounts: Object.freeze(counts("brand", "brand")),
    availabilityCounts: Object.freeze(counts("availability", "availability")),
    categoryCounts: Object.freeze(counts("category", "category")),
    technicalCounts: Object.freeze(technicalCounts),
    technicalRanges: Object.freeze(technicalRanges),
    priceBounds: Object.freeze({ min: priced.length ? Math.min(...priced) : null, max: priced.length ? Math.max(...priced) : null })
  });
}

function productValue(product, key) {
  if (key === "brand") return product.brandId;
  if (key === "availability") return product.inventory?.status;
  if (key === "category" || key === "subcategory") return product.primaryCategoryId;
  const value = product.normalizedAttributes?.[key];
  return value === true ? "yes" : value === false ? "no" : value;
}

function matchesProduct(product, query, omit = "") {
  if (query.q && !normalizeText(`${product.title} ${product.shortTitle || ""} ${product.sku || ""} ${product.model || ""} ${product.brandId || ""}`).includes(normalizeText(query.q))) return false;
  if (omit !== "price" && (query.minPrice !== null || query.maxPrice !== null)) {
    const amount = product.pricing?.amount;
    if (!Number.isFinite(amount) || amount <= 0 || (query.minPrice !== null && amount < query.minPrice) || (query.maxPrice !== null && amount > query.maxPrice)) return false;
  }
  const groups = { category: query.categoryIds, brand: query.brandIds, availability: query.availabilityIds, ...query.technicalFilters };
  return Object.entries(groups).every(([key, values]) => !values.length || key === omit
    || ((key === "category" && omit === "subcategory") || (key === "subcategory" && omit === "category"))
    || values.includes(String(productValue(product, key))));
}

function priceComparator(sort) {
  return (left, right) => {
    const a = Number.isFinite(left.pricing?.amount) && left.pricing.amount > 0 ? left.pricing.amount : null;
    const b = Number.isFinite(right.pricing?.amount) && right.pricing.amount > 0 ? right.pricing.amount : null;
    if (a === null || b === null) return a === null && b === null ? 0 : a === null ? 1 : -1;
    return sort === "price-desc" ? b - a : a - b;
  };
}

function categoryDescendants(categories, scope) {
  if (!scope || scope === "all") return null;
  const result = new Set([scope]);
  for (let changed = true; changed;) {
    changed = false;
    for (const category of categories) {
      if (result.has(category.parentId) && !result.has(category.id)) {
        result.add(category.id);
        changed = true;
      }
    }
  }
  return result;
}

function countBy(values, selector) {
  const result = {};
  for (const value of values) {
    const key = selector(value);
    if (key !== undefined && key !== null && key !== "") result[String(key)] = (result[String(key)] || 0) + 1;
  }
  return result;
}

const normalizeText = value => String(value || "").toLocaleLowerCase("uk").replace(/\s+/g, " ").trim();
const bounded = (value, fallback, maximum) => Math.min(maximum, Math.max(1, Math.trunc(Number(value) || fallback)));
