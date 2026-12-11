import { CatalogDataSource, normalizeScopedQuery } from "./data-source.mjs";

const EMPTY_PRODUCTS = Object.freeze([]);
const MAX_PUBLIC_PRODUCTS = 96;

export class PublicVisibilityCatalogDataSource extends CatalogDataSource {
  #source;
  #ids;
  #idSet;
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
  }

  get lastMetrics() { return this.#source.lastMetrics || null; }
  get publicProductIds() { return Object.freeze([...this.#ids]); }

  clearCache() {
    this.#cardsPromise = null;
    this.#source.clearCache?.();
  }

  async getCatalogVersion(options = {}) {
    return this.#source.getCatalogVersion(options);
  }

  async loadBootstrap(options = {}) {
    const [bootstrap, cards] = await Promise.all([
      this.#source.loadBootstrap(options),
      this.#loadCards(options)
    ]);
    return visibleBootstrap(bootstrap, cards);
  }

  async listProducts(query = {}, options = {}) {
    const normalized = normalizeScopedQuery(query);
    const requested = normalized.productIds.length
      ? normalized.productIds.filter(id => this.#idSet.has(id))
      : this.#ids;
    if (!requested.length) return emptyListing(normalized);
    return this.#source.listProducts({ ...query, productIds: requested }, options);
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
    if (!this.#idSet.has(id)) return null;
    const result = await this.#source.getProductById(id, options);
    return filterProductResult(result, this.#idSet);
  }

  async getProductBySlug(slug, options = {}) {
    if (!this.#ids.length) return null;
    const result = await this.#source.getProductBySlug(slug, options);
    return filterProductResult(result, this.#idSet);
  }

  async getProductsByIds(legacyIds = [], options = {}) {
    const ids = normalizeIds(legacyIds).filter(id => this.#idSet.has(id));
    if (!ids.length) return Object.freeze({ version: null, total: 0, products: EMPTY_PRODUCTS });
    return this.#source.getProductsByIds(ids, options);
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
      version: null,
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
    const products = Object.freeze((snapshot.products || []).filter(product => this.#idSet.has(product.id)));
    return Object.freeze({
      ...snapshot,
      products,
      totalProducts: products.length
    });
  }

  async #loadCards(options = {}) {
    if (!this.#ids.length) return EMPTY_PRODUCTS;
    if (!this.#cardsPromise || options.force) {
      this.#cardsPromise = this.#source.getProductsByIds(this.#ids, options)
        .then(result => Object.freeze((result?.products || []).filter(product => this.#idSet.has(product.id))))
        .catch(error => {
          this.#cardsPromise = null;
          throw error;
        });
    }
    return this.#cardsPromise;
  }
}

function normalizeIds(values) {
  return [...new Set((Array.isArray(values) ? values : []).map(String).map(value => value.trim()).filter(Boolean))];
}

function emptyListing(query) {
  return Object.freeze({ version: null, total: 0, page: query.page, pageSize: query.pageSize, hasMore: false, products: EMPTY_PRODUCTS });
}

function emptySearch(query) {
  return Object.freeze({ version: null, query: String(query || ""), totalProducts: 0, products: EMPTY_PRODUCTS, productHits: EMPTY_PRODUCTS, categories: EMPTY_PRODUCTS, brands: EMPTY_PRODUCTS, series: EMPTY_PRODUCTS });
}

function filterProductResult(result, allowed) {
  if (!result?.product || !allowed.has(result.product.id)) return null;
  return Object.freeze({
    ...result,
    relatedProducts: Object.freeze((result.relatedProducts || []).filter(product => allowed.has(product.id)))
  });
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
  const collections = Object.freeze((bootstrap.collections || []).map(collection => Object.freeze({
    ...collection,
    count: collectionCounts[collection.id] || 0
  })));
  return Object.freeze({
    ...bootstrap,
    totalProducts: products.length,
    categoryCounts: Object.freeze(categoryCounts),
    brandCounts: Object.freeze(brandCounts),
    collections
  });
}

function facetsFromCards(bootstrap, cards, query) {
  const normalized = normalizeScopedQuery(query);
  const categories = bootstrap.categories || [];
  const descendants = categoryDescendants(categories, normalized.scopeCategory);
  const scoped = cards.filter(product => (!descendants || descendants.has(product.primaryCategoryId))
    && (!normalized.scopeBrand || product.brandId === normalized.scopeBrand));
  const productValue = (product, key) => {
    if (key === "brand") return product.brandId;
    if (key === "availability") return product.inventory?.status;
    if (key === "category" || key === "subcategory") return product.primaryCategoryId;
    const value = product.normalizedAttributes?.[key];
    return value === true ? "yes" : value === false ? "no" : value;
  };
  const matches = (product, omit = "") => {
    if (normalized.q && !normalizeText(`${product.title} ${product.shortTitle || ""} ${product.sku || ""} ${product.model || ""}`).includes(normalizeText(normalized.q))) return false;
    if (omit !== "price" && (normalized.minPrice !== null || normalized.maxPrice !== null)) {
      const amount = product.pricing?.amount;
      if (!Number.isFinite(amount) || amount <= 0 || (normalized.minPrice !== null && amount < normalized.minPrice) || (normalized.maxPrice !== null && amount > normalized.maxPrice)) return false;
    }
    const groups = { category: normalized.categoryIds, brand: normalized.brandIds, availability: normalized.availabilityIds, ...normalized.technicalFilters };
    return Object.entries(groups).every(([key, values]) => !values.length || key === omit || values.includes(String(productValue(product, key))));
  };
  const counts = (key, omit) => countBy(scoped.filter(product => matches(product, omit)), product => productValue(product, key));
  const technicalCounts = {};
  for (const id of Object.keys(normalized.technicalFilters)) technicalCounts[id] = counts(id, id);
  const priced = scoped.filter(product => matches(product, "price")).map(product => product.pricing?.amount).filter(amount => Number.isFinite(amount) && amount > 0);
  return Object.freeze({
    version: bootstrap.version || null,
    total: scoped.filter(product => matches(product)).length,
    brandCounts: Object.freeze(counts("brand", "brand")),
    availabilityCounts: Object.freeze(counts("availability", "availability")),
    categoryCounts: Object.freeze(counts("category", "category")),
    technicalCounts: Object.freeze(technicalCounts),
    priceBounds: Object.freeze({ min: priced.length ? Math.min(...priced) : null, max: priced.length ? Math.max(...priced) : null })
  });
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
