(function () {
  const BASE_PRODUCTS = Array.isArray(window.sofievkaProducts) ? window.sofievkaProducts : [];
  const TERMOJET_PRODUCTS = Array.isArray(window.sofievkaTermojetProducts) ? window.sofievkaTermojetProducts : [];
  let CATALOG = window.sofievkaCatalog || null;
  let PRODUCTS = Array.isArray(CATALOG?.catalogProducts) && CATALOG.catalogProducts.length ? CATALOG.catalogProducts : (Array.isArray(CATALOG?.products) && CATALOG.products.length ? CATALOG.products : [...BASE_PRODUCTS, ...TERMOJET_PRODUCTS]);
  const SCOPED_PRODUCT_CACHE = new Map();
  const PDP_RAIL_LIMIT = 12;
  const VIEWED_HISTORY_LIMIT = 24;
  let salesUnits = window.sofievkaSalesUnits;
  // Supabase pages register canonical products (pricing.amount, images[]); cart, checkout and compare read the
  // legacy fields (price, image, primaryCategoryName), so canonical products are adapted on the way in.
  window.sofievkaRegisterScopedProducts = products => {
    const adapter = window.sofievkaProductLegacyAdapter;
    (Array.isArray(products) ? products : []).forEach(product => {
      if (!product?.id) return;
      const canonical = product.pricing && !("price" in product);
      SCOPED_PRODUCT_CACHE.set(product.id, canonical && adapter ? adapter.adaptProduct(product, {}) : product);
    });
  };
  const PRODUCT_TYPES = Array.isArray(window.sofievkaProductTypes) ? window.sofievkaProductTypes : [];
  let WATER = window.sofievkaWaterCatalog || { taxonomy: [], categoryBySlug: {}, report: { distribution: {} } };
  let WATER_PRODUCTS = Array.isArray(WATER.products) && WATER.products.length
    ? WATER.products
    : BASE_PRODUCTS.filter(product => product.category === "water");
  const PAGES = {
    brand: renderBrandExtended,
    solutions: renderSolutions,
    services: renderServices,
    contact: renderContact,
    delivery: () => renderArticle("Доставка й оплата", "Умови отримання замовлення", deliveryContent(), "Доставка по Україні", "Точні строки та вартість менеджер підтверджує після перевірки складу й габаритів."),
    warranty: () => renderArticle("Гарантія та сервіс", "Підтримка після покупки", warrantyContent(), "Потрібна діагностика?", "Підготуйте модель, серійний номер і документ про покупку — так ми швидше визначимо наступний крок."),
    about: renderAbout,
    faq: renderFaq,
    partnership: renderPartnership,
    privacy: () => renderLegal("Політика конфіденційності", privacyContent()),
    terms: () => renderLegal("Умови користування", termsContent()),
    returns: () => renderArticle("Обмін і повернення", "Зрозумілий порядок дій", returnsContent(), "Потрібно оформити звернення?", "Не встановлюйте та не використовуйте товар, якщо помітили невідповідність або пошкодження."),
    blog: renderBlog,
    portfolio: renderPortfolio,
    cart: renderCart,
    checkout: renderCheckout,
    favorites: renderFavorites,
    account: renderAccount
  };

  Object.assign(PAGES, {
    catalog: renderCatalogSystem,
    brand: renderBrandSystem,
    solutions: renderSolutionsExtended,
    services: renderServicesExtended,
    contact: renderContactExtended,
    delivery: renderDeliveryExtended,
    warranty: renderWarrantyExtended,
    about: renderAboutExtended,
    faq: renderFaqExtended,
    partnership: renderPartnershipExtended,
    returns: renderReturnsExtended,
    blog: renderBlogExtended,
    portfolio: renderPortfolioExtended,
    post: renderPostTemplate,
    buyers: renderBuyersExtended,
    search: renderSearchExtended,
    compare: renderCompareExtended,
    product: renderProductMaster,
    "not-found": renderNotFound,
    heating: () => renderCatalogSystem("heating"),
    "water-supply": () => renderCatalogSystem("water-supply"),
    climate: () => renderCatalogSystem("climate"),
    plumbing: () => renderCatalogSystem("plumbing"),
    installation: renderInstallationExtended,
    "service-center": renderServiceCenterExtended
  });

  const root = document.querySelector("[data-page-root]");
  const page = document.body.dataset.page;
  window.sofievkaPageShell = Object.freeze({
    header: headerExtended,
    footer: footerExtended,
    displaySku
  });
  if (!root || !PAGES[page]) return;
  const loadScript = source => new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src^="${source.split("?")[0]}"]`);
    if (existing) { if (window.sofievkaCatalogUI) resolve(); else existing.addEventListener("load", resolve, { once: true }); return; }
    const script = document.createElement("script");
    script.src = source;
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  });
  let salesUnitsPending = null;
  function ensureSalesUnits() {
    if (window.sofievkaSalesUnits) {
      salesUnits = window.sofievkaSalesUnits;
      return Promise.resolve(salesUnits);
    }
    if (!salesUnitsPending) {
      salesUnitsPending = new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "/catalog/sales-units.js";
        script.onload = () => window.sofievkaSalesUnits
          ? resolve(window.sofievkaSalesUnits) : reject(new Error("Sale-unit helper failed to initialize"));
        script.onerror = () => reject(new Error("Sale-unit helper failed to load"));
        document.head.append(script);
      }).then(helper => { salesUnits = helper; return helper; }, error => { salesUnitsPending = null; throw error; });
    }
    return salesUnitsPending;
  }
  // Info pages: the built-in texts below render first; site-pages.js then applies the copy edited
  // in /admin/pages (get_site_page). Pages that are mostly layout keep only their first screen editable.
  const SITE_PAGE_SLUGS = new Set(["about", "services", "installation", "service-center", "solutions", "partnership", "buyers", "delivery", "warranty", "returns", "faq", "privacy", "terms"]);
  const sitePages = !SITE_PAGE_SLUGS.has(page) ? null : window.sofievkaSitePages ? Promise.resolve(window.sofievkaSitePages) : new Promise(resolve => {
    const script = document.createElement("script");
    script.src = "/site-pages.js?v=20261002-pages-2";
    script.onload = () => resolve(window.sofievkaSitePages || null);
    script.onerror = () => resolve(null);
    document.head.append(script);
  });
  // Blog and cases: blog.html / portfolio.html keep their built-in cards as first paint;
  // site-posts.js then lists the posts published in /admin/blog and fills post.html.
  const SITE_POST_PAGES = new Set(["blog", "portfolio", "post"]);
  const sitePosts = !SITE_POST_PAGES.has(page) ? null : window.sofievkaSitePosts ? Promise.resolve(window.sofievkaSitePosts) : new Promise(resolve => {
    const script = document.createElement("script");
    script.src = "/site-posts.js?v=20261002-posts-1";
    script.onload = () => resolve(window.sofievkaSitePosts || null);
    script.onerror = () => resolve(null);
    document.head.append(script);
  });
  const CATALOG_PAGES = new Set(["catalog", "brand", "product", "search", "cart", "checkout", "favorites", "compare", "heating", "water-supply", "plumbing", "climate"]);
  const initialize = async () => {
    let catalogLoadError = null;
    // A delayed lightweight dependency must not leave a rejected catalogue
    // promise unobserved while we prepare the independent account/cart UI.
    window.sofievkaCatalogDataReady?.catch(() => {});
    try {
      await ensureSalesUnits();
      if (!window.sofievkaBrands) await loadScript("/brands-data.js?v=20260911-model-1");
      if (!window.sofievkaCatalog) await loadScript("/catalog-data.js?v=20261002-sections-2");
      if (window.sofievkaCatalogDataReady) await window.sofievkaCatalogDataReady;
      salesUnits = window.sofievkaSalesUnits;
      await prepareScopedPage(page);
      if (!window.sofievkaCatalogUI) await loadScript("/catalog-ui.js?v=20261002-stage2-1");
      if (window.sofievkaCatalogUIReady) await window.sofievkaCatalogUIReady;
      CATALOG = window.sofievkaCatalog || CATALOG;
      if (window.sofievkaCatalogScopedDataSource) {
        // An empty scoped response is authoritative: do not fall back to supplier feeds or revive
        // products that the public visibility policy deliberately removed.
        PRODUCTS = Array.isArray(CATALOG?.catalogProducts)
          ? CATALOG.catalogProducts
          : Array.isArray(CATALOG?.products) ? CATALOG.products : [];
      } else {
        PRODUCTS = Array.isArray(CATALOG?.catalogProducts) && CATALOG.catalogProducts.length ? CATALOG.catalogProducts : (Array.isArray(CATALOG?.products) && CATALOG.products.length ? CATALOG.products : PRODUCTS);
      }
      WATER = window.sofievkaWaterCatalog || WATER;
      WATER_PRODUCTS = window.sofievkaCatalogScopedDataSource && !PRODUCTS.length
        ? []
        : Array.isArray(WATER.products) && WATER.products.length ? WATER.products : WATER_PRODUCTS;
    } catch (error) { catalogLoadError = error; console.error("Catalog navigation failed to load", error); }
    // Only catalogue pages need the catalogue; contacts, delivery and the other company pages render without it.
    const catalogDown = catalogLoadError && window.sofievkaCatalogRemoteRequested;
    let pageContent;
    if (catalogDown && CATALOG_PAGES.has(page)) pageContent = catalogFailureMarkup();
    else {
      try { pageContent = PAGES[page](); }
      catch (error) { if (!catalogDown) throw error; console.error("Page failed to render without the catalogue", error); pageContent = catalogFailureMarkup(); }
    }
    if (catalogDown && pageContent === catalogFailureMarkup()) setNoindex();
    root.innerHTML = headerExtended() + `<main id="main" class="page-main">${pageContent}</main>` + footerExtended() + `<div class="toast" data-page-toast role="status" aria-live="polite"></div>`;
    if (page === "about") { countUpFacts(); refreshCatalogTotal(); }
    window.sofievkaCatalogUI?.trackProductImages(root);
    window.sofievkaSiteSettings?.applyHooks(root);
    window.sofievkaAccount?.decorateHeader(root);
    if (sitePages && !(catalogDown && CATALOG_PAGES.has(page))) sitePages.then(api => api?.apply(page, root)).catch(error => console.error("Page texts failed to load", error));
    if (sitePosts && !(catalogDown && CATALOG_PAGES.has(page))) sitePosts.then(api => api?.apply(page, root)).catch(error => console.error("Posts failed to load", error));
    bindGlobal();
    await bindExtendedPage(page);
  };
  async function prepareScopedPage(name) {
    const source = window.sofievkaCatalogScopedDataSource;
    if (!source) return;
    let products = [];
    let cartIds = [];
    let favoriteIds = [];
    let compareIds = [];
    try { cartIds = Object.keys(JSON.parse(localStorage.getItem("sofievka-cart")) || {}); } catch {}
    try { favoriteIds = JSON.parse(localStorage.getItem("sofievka-favorites")) || []; } catch {}
    try { compareIds = JSON.parse(localStorage.getItem("sofievka-compare")) || []; } catch {}
    // «Запитати ціну» links open /contact?product=<id>; the product is loaded so the form can name it.
    const requestedProduct = name === "contact" ? new URLSearchParams(location.search).get("product") || "" : "";
    const stateIds = [...new Set([requestedProduct, ...cartIds, ...favoriteIds, ...compareIds])].filter(Boolean).slice(0, 96);
    if (name === "product") {
      const slug = productPathSlug();
      const queryId = new URLSearchParams(location.search).get("id") || "";
      if (slug || queryId) {
        const result = slug ? await source.getProductBySlug(slug) : await source.getProductById(queryId);
        if (result?.product) products = [result.product, ...(result.relatedProducts || [])];
        const id = result?.product?.id || queryId;
        if (result?.product) window.sofievkaCurrentProductId = id;
        window.sofievkaScopedPdpResult = result;
        let viewedIds = [];
        try { viewedIds = JSON.parse(localStorage.getItem("sofievka-viewed")) || []; } catch {}
        const previousViewedIds = [...new Set((Array.isArray(viewedIds) ? viewedIds : []).filter(viewedId => viewedId && viewedId !== id))].slice(0, VIEWED_HISTORY_LIMIT);
        // Cart, favourites and compare products come in the same request: the header counts and the
        // «В обране» / «Порівняти» states need them, as on every other page.
        const loaded = new Set(products.map(product => product.id));
        const extraIds = [...new Set([...previousViewedIds, ...stateIds])].filter(extraId => !loaded.has(extraId)).slice(0, 96);
        if (extraIds.length) {
          const extra = await source.getProductsByIds(extraIds);
          const byId = new Map([...products, ...extra.products].map(product => [product.id, product]));
          window.sofievkaScopedViewedProducts = previousViewedIds.map(viewedId => byId.get(viewedId)).filter(Boolean);
          products = [...byId.values()];
        }
      }
    } else if (["cart", "checkout", "favorites", "compare"].includes(name)) {
      const queryIds = (new URLSearchParams(location.search).get("ids") || "").split(",").filter(Boolean);
      const ids = [...new Set([...stateIds, ...queryIds])].slice(0, 96);
      if (ids.length) products = (await source.getProductsByIds(ids)).products;
    } else if (stateIds.length) {
      products = (await source.getProductsByIds(stateIds)).products;
    }
    if (!products.length) return;
    const bootstrap = window.sofievkaCatalogSnapshot;
    window.sofievkaInstallCatalogSnapshot(Object.freeze({ ...bootstrap, products: Object.freeze(products) }), { useRawCatalog: false });
    window.sofievkaRegisterScopedProducts(products);
    window.sofievkaInstallPdp?.();
    window.sofievkaInstallCatalogSearch?.();
  }
  function catalogFailureMarkup() {
    return `<section class="page-section"><div class="container"><div class="catalog-empty" role="alert"><span aria-hidden="true">!</span><h1>Каталог тимчасово недоступний</h1><p>Не вдалося завантажити каталог. Оновіть сторінку або зателефонуйте нам: <a href="tel:+380503582284">+38 (050) 358-22-84</a>.</p><button class="button button--primary" type="button" onclick="location.reload()">Спробувати ще раз</button></div></div></section>`;
  }
  function money(value) { return new Intl.NumberFormat("uk-UA", { maximumFractionDigits: 2 }).format(Number(value) || 0) + " грн"; }
  function productCountLabel(count) { const value = Math.abs(Number(count) || 0); const ending = value % 10 === 1 && value % 100 !== 11 ? "товар" : [2, 3, 4].includes(value % 10) && ![12, 13, 14].includes(value % 100) ? "товари" : "товарів"; return `${value} ${ending}`; }
  function setNoindex() { if (document.head.hasAttribute?.("data-seo-rendered")) return; let meta = document.querySelector('meta[name="robots"]'); if (!meta) { meta = document.createElement("meta"); meta.name = "robots"; document.head.append(meta); } meta.content = "noindex, follow"; document.querySelector('link[rel="canonical"]')?.remove(); }
  function setCanonical(path) { if (document.head.hasAttribute?.("data-seo-rendered")) return; let link = document.querySelector('link[rel="canonical"]'); if (!link) { link = document.createElement("link"); link.rel = "canonical"; document.head.append(link); } link.href = `https://sofievka.vercel.app${path}`; }
  // cart(), favorites() and compareSelection() list only products this page has loaded; every change starts
  // from the whole saved value (savedCart/savedList), so a product the page has not loaded is never dropped.
  function savedCart() { try { const value = JSON.parse(localStorage.getItem("sofievka-cart")); return value && typeof value === "object" && !Array.isArray(value) ? value : {}; } catch { return {}; } }
  function savedList(key) { try { const value = JSON.parse(localStorage.getItem(key)); return Array.isArray(value) ? value : []; } catch { return []; } }
  function cart() { return Object.fromEntries(Object.entries(savedCart()).filter(([id, quantity]) => productById(id) && Number(quantity) > 0).map(([id, quantity]) => [id, salesUnits.wholeQuantity(quantity)])); }
  function saveCart(value) { localStorage.setItem("sofievka-cart", JSON.stringify(value)); updateCounts(); }
  function trackCartChange(id, delta) {
    if (!delta) return;
    window.sofievkaSiteSettings?.trackCommerce?.(delta > 0 ? "add_to_cart" : "remove_from_cart", [{ product: productById(id), quantity: Math.abs(delta) }]);
  }
  function setCartQuantity(id, quantity) {
    const value = savedCart();
    const previous = Number(value[id]) || 0;
    if (quantity > 0) value[id] = salesUnits.wholeQuantity(quantity); else delete value[id];
    saveCart(value);
    trackCartChange(id, (value[id] || 0) - previous);
  }
  function favorites() { return savedList("sofievka-favorites").filter(id => productById(id)); }
  function saveFavorites(value) { localStorage.setItem("sofievka-favorites", JSON.stringify(value)); updateCounts(); }
  function productById(id) { return SCOPED_PRODUCT_CACHE.get(id) || PRODUCTS.find(item => item.id === id) || null; }
  // Some supplier texts arrive with HTML entities already in them (&lt;); decode first so they are not escaped twice.
  function decodeEntities(value) { return String(value ?? "").replace(/&(?:#(\d+)|#x([0-9a-f]+)|(lt|gt|amp|quot|apos|nbsp));/gi, (entity, dec, hex, name) => dec ? String.fromCodePoint(+dec) : hex ? String.fromCodePoint(parseInt(hex, 16)) : ({ lt: "<", gt: ">", amp: "&", quot: '"', apos: "'", nbsp: " " })[name.toLowerCase()]); }
  function escapeHtml(value) { return decodeEntities(value).replace(/[&<>'"]/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[character]); }
  // A code the customer can match with an invoice or a price list, or "" when the stored SKU is an
  // import placeholder (final audit AUD-034): a slug with the brand prefix («altep-p20-5»,
  // «baxi-сонячнии-колектор-sb20», «TJ-new_…»), the word «запит», or a product name used as a code.
  function displaySku(product) {
    const sku = String(product?.sku || product?.id || "").trim();
    if (!sku) return "";
    if (/^(altep|baxi|buderus|focus)-/i.test(sku) || /^tj-new_/i.test(sku) || /запит/i.test(sku)) return "";
    const brand = String(product?.brandId || product?.brand || "").trim().toLowerCase().replace(/\s+/g, "-");
    if (brand && sku.toLowerCase().startsWith(`${brand}-`) && sku === sku.toLowerCase() && /[a-zа-яіїєґ]{3,}-[a-zа-яіїєґ0-9]/.test(sku.slice(brand.length + 1))) return "";
    if (sku.toLowerCase() === String(product?.title || "").trim().toLowerCase()) return "";
    // «Датчик Холла», «Розгалужувач RS-8»: a Ukrainian word first means a name, not a manufacturer code.
    if (/^[А-ЯІЇЄҐ][а-яіїєґ’']{3,}\s/.test(sku)) return "";
    return sku;
  }
  function productUrl(product) { return product?.slug ? `/product/${encodeURIComponent(product.slug)}` : `/product?id=${encodeURIComponent(product.id)}`; }
  // Product pages live at /product/<slug>; old /product?id=<legacy id> links still open and are rewritten to the slug.
  function productPathSlug() { const match = location.pathname.match(/^\/product\/([^/]+)\/?$/); return match ? decodeURIComponent(match[1]).toLowerCase() : ""; }
  function currentProductId() {
    if (window.sofievkaCurrentProductId) return window.sofievkaCurrentProductId;
    const id = new URLSearchParams(location.search).get("id");
    if (id) return id;
    const slug = productPathSlug();
    return slug ? PRODUCTS.find(item => item.slug === slug)?.id || "" : "";
  }
  function brandUrl(product) { return CATALOG?.brandUrl(product.brandId || CATALOG.slugify(product.brand)) || `/brands/${encodeURIComponent(product.brand.toLocaleLowerCase("en"))}`; }
  function compareSelection() { return savedList("sofievka-compare").filter(id => productById(id)).slice(0, 4); }
  function saveCompare(value) { localStorage.setItem("sofievka-compare", JSON.stringify(value)); }
  function toggleCompare(id) {
    const product = productById(id);
    if (!product) return false;
    const value = compareSelection();
    if (value.includes(id)) { saveCompare(value.filter(item => item !== id)); toast("Видалено з порівняння"); return false; }
    const first = productById(value[0]);
    if (first && first.compareType !== product.compareType) { toast(`Порівнювати можна лише товари типу «${first.primaryCategoryName}»`); return false; }
    if (value.length >= 4) { toast("У порівнянні вже 4 товари"); return false; }
    saveCompare([...value, id]); toast("Додано до порівняння", { href: "/compare", label: `Порівняти (${value.length + 1})` }); return true;
  }
  function addToCart(id, qty = 1) { setCartQuantity(id, (Number(savedCart()[id]) || 0) + salesUnits.wholeQuantity(qty)); toast("Товар додано до кошика", { href: "/cart", label: "Перейти до кошика" }); }
  function toggleFavorite(id) { const saved = savedList("sofievka-favorites"); const active = !saved.includes(id); saveFavorites(active ? [...saved, id] : saved.filter(item => item !== id)); toast(active ? "Додано в обране" : "Видалено з обраного"); return active; }
  // link: { href, label } opens a page, { action, label } runs a function (e.g. «Повернути» after a removal).
  function toast(message, link) { const el = document.querySelector("[data-page-toast]"); if (!el) return; el.textContent = message; if (link) { const control = document.createElement(link.action ? "button" : "a"); if (link.action) { control.type = "button"; control.addEventListener("click", () => { el.classList.remove("is-visible"); link.action(); }, { once: true }); } else control.href = link.href; control.textContent = link.label; el.append(" ", control); } el.classList.add("is-visible"); clearTimeout(window.pageToast); window.pageToast = setTimeout(() => el.classList.remove("is-visible"), link ? 4500 : 2400); }

  function crumbs(current) { return `<nav class="page-breadcrumbs" aria-label="Хлібні крихти"><a href="/">Головна</a><span>/</span><span aria-current="page">${current}</span></nav>`; }
  // Breadcrumbs name the page, not its headline (the headline is editable in /admin/pages).
  const PAGE_NAMES = { about: "Про нас", contact: "Контакти", solutions: "Комплексні рішення", services: "Послуги", installation: "Монтаж", "service-center": "Сервісний центр", delivery: "Доставка й оплата", warranty: "Гарантія та сервіс", returns: "Обмін і повернення", faq: "Часті запитання", partnership: "Для монтажників", buyers: "Покупцям", blog: "Блог", portfolio: "Кейси", privacy: "Політика конфіденційності", terms: "Умови користування", compare: "Порівняння", cart: "Кошик" };
  function hero(kicker, title, lead, light = false) { return `<section class="page-hero${light ? " page-hero--light" : ""}"><div class="container">${crumbs(PAGE_NAMES[document.body.dataset.page] || title)}<div class="page-hero__grid"><div><p class="page-kicker">${kicker}</p><h1>${title}</h1></div><p class="page-hero__lead">${lead}</p></div></div></section>`; }
  function productCard(product) { return extendedProductCard(product); }

  function renderSolutions() { return hero("Готові комплектації", "Рішення для системи в цілому", "Обладнання, автоматика, арматура та монтажні матеріали розглядаються разом — до оформлення замовлення.") + `<section class="page-section"><div class="container"><div class="solution-grid"><article class="solution-card"><div class="solution-card__media"><img src="/assets/images/solution-boiler-room.webp" alt="Комплект обладнання котельні"></div><div class="solution-card__body"><h2>Опалення приватного будинку</h2><p>Котел, циркуляція, розподіл, автоматика й безпека.</p><a class="text-link" href="/contact">Запросити комплектацію →</a></div></article><article class="solution-card"><div class="solution-card__media"><img src="/assets/images/hero-water.webp" alt="Обладнання системи водопостачання"></div><div class="solution-card__body"><h2>Водопостачання</h2><p>Джерело, насос, автоматика, бак, фільтрація та споживачі.</p><a class="text-link" href="/contact">Запросити комплектацію →</a></div></article><article class="solution-card"><div class="solution-card__media"><img src="/assets/images/hero-climate.webp" alt="Обладнання кліматичної системи"></div><div class="solution-card__body"><h2>Клімат</h2><p>Обладнання, розподіл повітря, зони та керування.</p><a class="text-link" href="/contact">Запросити комплектацію →</a></div></article></div></div></section><section class="page-section page-section--white"><div class="container"><div class="page-heading"><h2>Як формується рішення</h2><p>Без квізів і автоматичних обіцянок: вихідні дані перевіряє спеціаліст, а результат фіксується у специфікації.</p></div><div class="process-list"><article><span>01</span><h3>Задача</h3><p>Площа, джерело, режими роботи та обмеження.</p></article><article><span>02</span><h3>Розрахунок</h3><p>Робочі параметри й технічна сумісність.</p></article><article><span>03</span><h3>Специфікація</h3><p>Основне обладнання та потрібні для монтажу позиції.</p></article><article><span>04</span><h3>Реалізація</h3><p>Доставка, монтаж, запуск і сервіс.</p></article></div></div></section>`; }

  function renderServices() { return hero("Монтаж і сервіс", "Від підбору до стабільної роботи", "Один контекст для консультації, доставки, монтажу, запуску та подальшого обслуговування.") + `<section class="page-section"><div class="container"><div class="process-list"><article><span>01</span><h3>Підбір</h3><p>Перевіряємо потужність, напір, монтажні умови й сумісність.</p></article><article><span>02</span><h3>Доставка</h3><p>Узгоджуємо склад, комплектацію, спосіб та строк отримання.</p></article><article><span>03</span><h3>Монтаж і запуск</h3><p>Обсяг робіт і відповідальність сторін фіксуємо до початку.</p></article><article><span>04</span><h3>Сервіс</h3><p>Діагностика, планове обслуговування та гарантійні звернення.</p></article></div></div></section><section class="page-section page-section--white"><div class="container"><div class="page-heading"><h2>Що підготувати для оцінки</h2><p>Чим точніші вихідні дані, тим менше ризику переробок і незапланованих витрат.</p></div><div class="info-grid"><article><img src="/assets/icons/icon-engineer.svg" alt=""><h3>Опис об’єкта</h3><p>Тип приміщення, площа, етап будівництва та бажаний результат.</p></article><article><img src="/assets/icons/icon-installation.svg" alt=""><h3>Фото або проєкт</h3><p>Існуюча система, вузли підключення та доступне місце.</p></article><article><img src="/assets/icons/icon-service.svg" alt=""><h3>Модель обладнання</h3><p>Для сервісу — шильдик, серійний номер та опис симптомів.</p></article></div></div></section><section class="page-section"><div class="container"><div class="aside-card" style="position:static;display:grid;grid-template-columns:1fr auto;gap:28px;align-items:center"><div><h2>Обговоримо ваш об’єкт</h2><p>Залиште контакти або зателефонуйте. Менеджер уточнить дані й наступний крок.</p></div><a class="button button--primary" href="/contact">Зв’язатися</a></div></div></section>`; }

  // Stores and contacts come from the shop settings (site-settings.js, edited in /admin/settings).
  function siteSettings() { return window.sofievkaSiteSettings?.current || null; }
  function contactStoresMarkup() {
    const settings = siteSettings();
    if (!settings) return "";
    return settings.stores.map(store => `<section class="contact-store"><h2>${escapeHtml(store.title || store.city)}</h2><dl class="contact-details">
      ${store.phones.length ? `<div><dt>Телефон</dt><dd>${store.phones.map(phone => `<a href="${window.sofievkaSiteSettings.phoneHref(phone)}">${escapeHtml(phone)}</a>`).join("<br>")}</dd></div>` : ""}
      ${store.email ? `<div><dt>Email</dt><dd><a href="mailto:${escapeHtml(store.email)}">${escapeHtml(store.email)}</a></dd></div>` : ""}
      ${store.hours.length ? `<div><dt>Графік</dt><dd>${store.hours.map(escapeHtml).join("<br>")}</dd></div>` : ""}
      <div><dt>Адреса</dt><dd>${escapeHtml(store.address)}</dd></div></dl></section>`).join("");
  }
  function contactRoutesMarkup() {
    const settings = siteSettings();
    if (!settings) return "";
    return settings.stores.map(store => `<a class="button button--primary" href="${escapeHtml(window.sofievkaSiteSettings.mapRoute(store.mapQuery || store.address))}" target="_blank" rel="noreferrer">${settings.stores.length > 1 ? `Маршрут: ${escapeHtml(store.city || store.title)}` : "Прокласти маршрут"}</a>`).join("");
  }
  // Google map of one store at a time; the tabs switch the store.
  function contactMapMarkup(active = 0) {
    const settings = siteSettings();
    const stores = (settings?.stores || []).filter(store => store.mapQuery || store.address);
    if (!stores.length) return "";
    const index = Math.min(active, stores.length - 1);
    const store = stores[index];
    const tabs = stores.length > 1 ? `<div class="contact-map__tabs" role="tablist">${stores.map((item, i) => `<button type="button" role="tab" aria-selected="${i === index}" data-map-store="${i}">${escapeHtml(item.city || item.title)}</button>`).join("")}</div>` : "";
    return `${tabs}<iframe src="${escapeHtml(window.sofievkaSiteSettings.mapEmbed(store.mapQuery || store.address))}" title="Карта: ${escapeHtml(store.title || store.city || store.address)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade"></iframe>`;
  }
  document.addEventListener("click", event => {
    const tab = event.target.closest("[data-map-store]");
    const frame = tab?.closest("[data-site-map]");
    if (frame) frame.innerHTML = contactMapMarkup(Number(tab.dataset.mapStore) || 0);
  });
  // Footer columns fold on phones, as on the homepage (script.js); delegated because
  // site-settings.js re-renders the menu columns.
  document.documentElement.classList.add("footer-accordion-ready");
  document.addEventListener("click", event => {
    const toggle = event.target.closest?.(".footer__toggle");
    const section = toggle?.closest("[data-footer-section]");
    if (!section) return;
    const open = section.classList.toggle("is-open");
    toggle.setAttribute("aria-expanded", String(open));
    const mark = toggle.querySelector("b");
    if (mark) mark.textContent = open ? "−" : "+";
  });
  function refreshSiteSettingsBlocks() {
    document.querySelectorAll("[data-site-map]").forEach(node => { node.innerHTML = contactMapMarkup(Number(node.querySelector('[aria-selected="true"]')?.dataset.mapStore) || 0); });
    document.querySelectorAll("[data-site-stores]").forEach(node => { node.innerHTML = contactStoresMarkup(); });
    document.querySelectorAll("[data-site-routes]").forEach(node => { node.innerHTML = contactRoutesMarkup(); });
    window.sofievkaSiteSettings?.applyHooks();
  }
  window.sofievkaSiteSettings?.onChange(refreshSiteSettingsBlocks);

  function renderContact() { return hero("Контакти", "Поговоріть із фахівцем", "Допоможемо знайти товар за кодом, перевірити сумісність або підготувати комплектацію.", true) + `<section class="page-section"><div class="container"><div class="contact-grid"><div><div data-site-stores>${contactStoresMarkup()}</div></div><div class="contact-map"><p class="page-kicker">Магазин і консультація</p><h2>Перед візитом уточніть наявність конкретної моделі</h2><p>Менеджер перевірить склад і підготує товар або консультацію до вашого приїзду.</p><div class="contact-routes" data-site-routes>${contactRoutesMarkup()}</div></div></div></div></section>`; }

  function renderArticle(title, kicker, content, asideTitle, asideText) { return hero(kicker, title, "Практична інформація до покупки та після отримання замовлення.", true) + `<section class="page-section page-section--white"><div class="container content-layout"><article class="prose">${content}</article><aside class="aside-card"><h2>${asideTitle}</h2><p>${asideText}</p><a class="button button--secondary" href="/contact">Зв’язатися з нами</a><div class="link-list"><a href="/delivery">Доставка й оплата <span>→</span></a><a href="/warranty">Гарантія <span>→</span></a><a href="/returns">Повернення <span>→</span></a></div></aside></div></section>`; }
  function deliveryContent(){ return `<h2>Як отримати замовлення</h2><p>Доступні відправлення перевізником по Україні та самовивіз після підтвердження готовності. Спосіб отримання залежить від габаритів, ваги, складу відвантаження та особливостей конкретного обладнання.</p><h2>Підтвердження строку</h2><ol><li>Менеджер перевіряє фактичну наявність усіх позицій.</li><li>Узгоджує місце отримання та орієнтовний строк.</li><li>Для комплектів перевіряє, що замовлення можна відправити без втрати потрібних компонентів.</li></ol><h2>Оплата</h2><p>Доступні способи оплати та потребу в передоплаті менеджер повідомляє до підтвердження замовлення. Для юридичних осіб готується рахунок і комплект супровідних документів.</p><h2>Перевірка при отриманні</h2><p>Огляньте упаковку, комплектацію та відсутність видимих пошкоджень у присутності представника перевізника. Якщо є проблема, зафіксуйте її до завершення отримання та зв’яжіться з магазином.</p>`; }
  function warrantyContent(){ return `<h2>Гарантія виробника</h2><p>Гарантійний строк і умови залежать від бренду та конкретної моделі. Підставою для звернення є документ про покупку, серійний номер і дотримання вимог виробника до монтажу та експлуатації.</p><h2>Перед зверненням</h2><ul><li>Підготуйте точну назву моделі та серійний номер.</li><li>Опишіть симптом і коли він виник.</li><li>Додайте фото підключення або повідомлення на дисплеї, якщо це безпечно.</li><li>Не розбирайте обладнання самостійно.</li></ul><h2>Що відбувається далі</h2><p>Ми уточнюємо обставини, перевіряємо документи та визначаємо коректний маршрут: консультація, діагностика, авторизований сервіс або інше рішення відповідно до умов виробника.</p><h2>Монтаж має значення</h2><p>Для частини обладнання гарантія пов’язана з кваліфікованим монтажем, введенням в експлуатацію та регулярним обслуговуванням. Ці умови потрібно перевірити до встановлення.</p>`; }
  function returnsContent(){ return `<h2>До відправлення назад</h2><p>Спочатку повідомте номер замовлення, модель і причину звернення. Ми перевіримо категорію товару, стан, комплектність та документи й погодимо спосіб передачі.</p><h2>Збережіть комплектність</h2><ul><li>Товар, аксесуари, документація та заводське пакування.</li><li>Документ, що підтверджує покупку.</li><li>Відсутність слідів монтажу або використання, якщо йдеться про товар належної якості.</li></ul><h2>Пошкодження при доставці</h2><p>Огляд виконується у відділенні або при кур’єрі. Видиме пошкодження упаковки чи товару потрібно одразу зафіксувати актом перевізника та повідомити магазин.</p><h2>Важливе уточнення</h2><p>Можливість обміну або повернення залежить від стану товару, його категорії, індивідуальної комплектації та чинних норм. Фінальну процедуру підтверджує відповідальний менеджер після перевірки звернення.</p>`; }

  function renderAbout(){ return hero("Про компанію", "Інженерний магазин, а не просто вітрина", "Ми будуємо роботу навколо сумісності системи, зрозумілої комплектації та підтримки після покупки.") + `<section class="page-section"><div class="container content-layout"><article class="prose"><h2>Наш підхід</h2><p>ТД «Софіївка» працює з обладнанням для опалення, водопостачання, сантехніки та клімату. Для покупця важлива не лише окрема модель, а те, як вона працюватиме разом з іншими компонентами.</p><p>Тому ми відокремлюємо підтверджені характеристики від припущень, уточнюємо вихідні дані та формуємо комплектацію до замовлення. Там, де потрібен розрахунок або огляд об’єкта, ми прямо про це говоримо.</p><h2>Що це дає</h2><ul><li>Менше ризику несумісних покупок.</li><li>Зрозумілий перелік потрібного для монтажу.</li><li>Один контекст від консультації до сервісу.</li><li>Документація та гарантійний маршрут без зайвих обіцянок.</li></ul></article><aside class="aside-card"><h2>Потрібен підбір?</h2><p>Опишіть задачу та надішліть наявні фото або проєкт.</p><a class="button button--primary" href="/contact">Зв’язатися</a></aside></div></section>`; }

  function renderFaq(){ const items=[["Як перевірити сумісність товару?","Надішліть модель наявного обладнання, фото шильдика або схему системи. Для систем очищення води важливі аналіз води, витрата та умови підключення."],["Звідки надходять ціни та наявність?","Назви, ціни, статус наявності, описи й зображення 176 товарів Ecosoft та 343 товарів Termojet імпортовані з каталогів постачальників. Перед оплатою замовлення додатково підтверджує менеджер."],["Чи можна замовити монтаж разом з обладнанням?","Так, після уточнення географії, обсягу робіт і стану об’єкта. Оцінка та межі відповідальності погоджуються до початку робіт."],["Як дізнатися строк доставки?","Менеджер перевіряє склад відвантаження, габарити та доступний спосіб перевезення, після чого підтверджує орієнтовний строк."],["Що потрібно для гарантійного звернення?","Модель, серійний номер, документ про покупку, опис симптомів і, за можливості, фото підключення або повідомлення на дисплеї."],["Працюєте з монтажниками та підприємствами?","Так. Передбачено окремий процес для специфікацій, рахунків, документів і повторних закупівель."]]; return hero("Допомога", "Часті запитання", "Короткі відповіді про підбір, доставку, монтаж і сервіс.", true)+`<section class="page-section page-section--white"><div class="container"><div class="faq-list">${items.map(([q,a])=>`<details class="faq-item"><summary>${q}</summary><p>${a}</p></details>`).join("")}</div></div></section>`; }

  function renderPartnership(){ return hero("Для професіоналів", "Закупівлі за специфікацією", "Монтажникам, проєктантам і бізнесу — швидкий пошук за кодом, документи та комплектація об’єкта.") + `<section class="page-section"><div class="container"><div class="info-grid"><article><img src="/assets/icons/icon-engineer.svg" alt=""><h2>Технічна підтримка</h2><p>Перевірка моделей, характеристик і сумісних компонентів.</p></article><article><img src="/assets/icons/icon-delivery.svg" alt=""><h2>Комплектація об’єкта</h2><p>Зведення позицій, доступності та графіка постачання.</p></article><article><img src="/assets/icons/icon-warranty.svg" alt=""><h2>Документи</h2><p>Рахунки, супровідні документи та матеріали виробника.</p></article></div></div></section><section class="page-section page-section--white"><div class="container content-layout"><article class="prose"><h2>Як почати</h2><ol><li>Надішліть реквізити та контакт відповідальної особи.</li><li>Додайте специфікацію у зручному форматі або список кодів.</li><li>Позначте об’єкт, бажаний строк і спосіб отримання.</li><li>Менеджер повернеться з перевіреною пропозицією та питаннями.</li></ol><h2>Без вигаданих “персональних цін”</h2><p>Комерційні умови залежать від бренду, обсягу, регулярності та способу оплати. Вони підтверджуються індивідуально, а не показуються як універсальна обіцянка.</p></article><aside class="aside-card"><h2>Надіслати специфікацію</h2><p>Вкажіть об’єкт у темі листа, додайте коди та кількість.</p><a class="button button--primary" href="mailto:sofievkakyiv@ukr.net?subject=Специфікація%20об’єкта" data-site-primary-email>sofievkakyiv@ukr.net</a></aside></div></section>`; }

  function renderLegal(title, content){ return hero("Правова інформація", title, "Базова редакція для структури сайту. Перед комерційним запуском текст має пройти юридичну перевірку та отримати підтверджені реквізити.", true)+`<section class="page-section page-section--white"><div class="container content-layout"><article class="prose">${content}</article><aside class="aside-card"><h2>Статус документа</h2><p>Робоча редакція від 18 серпня 2026 року. Контактні й юридичні реквізити потрібно підтвердити перед прийманням замовлень.</p><a class="button button--secondary" href="/contact">Поставити запитання</a></aside></div></section>`; }
  function privacyContent(){ return `<h2>Які дані можуть оброблятися</h2><p>Контактні дані, зміст звернення, склад замовлення, адреса доставки, технічна інформація про пристрій та службові дані, необхідні для безпеки й роботи сайту.</p><h2>Для чого використовуються дані</h2><ul><li>Опрацювання замовлень і консультацій.</li><li>Організація доставки, оплати, гарантії та сервісу.</li><li>Виконання законних обов'язків і захист від зловживань.</li><li>Аналітика роботи сайту — лише після належного налаштування згоди.</li></ul><h2>Передача третім сторонам</h2><p>Дані можуть передаватися перевізникам, платіжним і сервісним партнерам лише в обсязі, потрібному для відповідної послуги та за наявності правової підстави.</p><h2>Ваші права</h2><p>Ви можете звернутися щодо доступу, уточнення або видалення даних у межах, дозволених законодавством та обов'язками продавця.</p>`; }
  function termsContent(){ return `<h2>Призначення сайту</h2><p>Сайт надає інформацію про асортимент, послуги та способи зв'язку. Замовлення підтверджується менеджером після перевірки товарних даних.</p><h2>Технічна інформація</h2><p>Характеристики мають звірятися з офіційною документацією конкретної моделі. Онлайн-опис не замінює проєкт, розрахунок або інструкцію з монтажу.</p><h2>Оформлення замовлення</h2><p>Замовлення вважається погодженим після перевірки наявності, ціни, комплектації, способу оплати й доставки та підтвердження менеджером.</p><h2>Інтелектуальна власність</h2><p>Назви брендів і товарні знаки належать їхнім правовласникам. Матеріали сайту не можна відтворювати поза межами, дозволеними законом або окремою згодою.</p>`; }

  function renderBlog(){ const cards=[["Підбір","Що підготувати для підбору циркуляційного насоса","Монтажна довжина, робоча точка, тип системи й режим керування — мінімум даних для змістовної консультації."],["Опалення","Чому потужність котла — не єдиний критерій","Димохід, гідравліка, гаряча вода, автоматика та умови сервісу впливають на остаточне рішення."],["Експлуатація","Як прийняти технічне обладнання у перевізника","Перевірка упаковки, моделі, комплектності та фіксація пошкоджень до завершення отримання."]]; return hero("Практичні матеріали","Корисно знати","Короткі технічні пояснення без підміни проєктування та інструкцій виробника.",true)+`<section class="page-section"><div class="container"><div class="article-grid">${cards.map(([k,t,d])=>`<article class="editorial-card"><span>${k}</span><div><h2>${t}</h2><p>${d}</p></div></article>`).join("")}</div><p class="notice" style="margin-top:32px">Повні статті будуть опубліковані після технічної та редакційної перевірки.</p></div></section>`; }
  function renderPortfolio(){ return hero("Реалізовані об’єкти","Рішення, які можна перевірити","Ми не публікуємо вигадані кейси. Тут з’являться підтверджені об’єкти з фотографіями, складом системи та межами виконаних робіт.") + `<section class="page-section"><div class="container"><div class="portfolio-grid"><article class="editorial-card"><span>Формат кейсу</span><div><h2>Вихідна задача</h2><p>Тип об’єкта, обмеження та критерії, за якими обиралося рішення.</p></div></article><article class="editorial-card"><span>Формат кейсу</span><div><h2>Склад системи</h2><p>Перевірені моделі, ключові вузли та монтажні матеріали без рекламного перебільшення.</p></div></article><article class="editorial-card"><span>Формат кейсу</span><div><h2>Результат і сервіс</h2><p>Фактичний обсяг робіт, запуск, документація та подальше обслуговування.</p></div></article></div><div class="empty-state" style="margin-top:32px"><h2>Готуємо перші підтверджені кейси</h2><p>Фото й результати будуть додані після дозволу замовників та технічної перевірки описів.</p><a class="button button--secondary" href="/solutions">Переглянути напрями рішень</a></div></div></section>`; }

  function renderCart(){ const lines=Object.entries(cart()); return hero("Кошик","Ваше замовлення","",true)+`<section class="page-section page-section--shop"><div class="container" data-cart-view>${cartMarkup(lines)}</div></section>`; }
  function linePrice(product) { return Number(product?.price) > 0 ? Number(product.price) : null; }
  function cartTotals(lines) {
    const summary = salesUnits.basket(lines.map(([id, quantity]) => ({ product: productById(id), quantity })));
    return lines.reduce((acc, [id, q]) => {
      const price = linePrice(productById(id));
      if (price === null) acc.unpriced += 1; else acc.total += price * q;
      return acc;
    }, { total: 0, unpriced: 0, count: summary.count, quantityLabel: summary.label });
  }
  function totalLabel(totals) {
    if (!totals.unpriced) return money(totals.total);
    return totals.total ? `${money(totals.total)} + уточнення` : "Після уточнення";
  }
  const CART_MAX_QUANTITY = 999;
  // One line: photo, name and code with «Видалити», quantity, line total (with the unit price when more than one).
  function cartLineMarkup(id, q) {
    const p = productById(id);
    const sku = displaySku(p);
    const key = escapeHtml(id);
    return `<article class="cart-item" data-cart-line="${key}"><a class="cart-item__image" href="${productUrl(p)}"><img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.title)}"></a>`
      + `<div class="cart-item__info"><h2><a href="${productUrl(p)}">${escapeHtml(p.title)}</a></h2>${sku ? `<p>Код товару: ${escapeHtml(sku)}</p>` : ""}`
      + `<button class="cart-item__remove" type="button" data-remove="${key}" aria-label="Видалити з кошика: ${escapeHtml(p.title)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>Видалити</button></div>`
      + `<div class="cart-item__qty" role="group" aria-label="Кількість, ${salesUnits.label(p)}"><button type="button" data-qty="${key}" data-delta="-1" aria-label="Зменшити кількість"${q <= 1 ? " disabled" : ""}>−</button><input type="number" min="1" max="${CART_MAX_QUANTITY}" step="1" value="${q}" inputmode="numeric" data-qty-input="${key}" aria-label="Кількість, ${salesUnits.label(p)}"><button type="button" data-qty="${key}" data-delta="1" aria-label="Збільшити кількість"${q >= CART_MAX_QUANTITY ? " disabled" : ""}>+</button></div>`
      + `<div class="cart-item__price">${cartLinePriceMarkup(linePrice(p), q, p)}</div></article>`;
  }
  function cartLinePriceMarkup(price, q, product) {
    return `<strong>${price === null ? "Ціну уточнюйте" : money(price * q)}</strong>${price !== null && (q > 1 || salesUnits.code(product) === "m") ? `<span>${salesUnits.price(price, product, money)} × ${salesUnits.quantityLabel(q, product)}</span>` : ""}`;
  }
  function cartSummaryRows(totals) {
    return `<div><dt>Товари, ${totals.quantityLabel}</dt><dd>${totals.total ? money(totals.total) : "—"}</dd></div>${totals.unpriced ? `<div><dt>Ціна за запитом</dt><dd>${totals.unpriced} поз.</dd></div>` : ""}<div><dt>Доставка</dt><dd>після уточнення</dd></div><div class="order-summary__total"><dt>До оплати</dt><dd>${totalLabel(totals)}</dd></div>`;
  }
  // Use the current basket locally. The URL carries no customer or item data.
  function cartSpecification() {
    const lines = Object.entries(cart());
    const saved = Object.values(savedCart()).filter(value => Number(value) > 0);
    if (!lines.length || lines.length !== saved.length) return "";
    return lines.map(([id, quantity]) => {
      const product = productById(id);
      const sku = (displaySku(product) || String(id)).replace(/[\r\n\t]/g, " ").trim();
      const unit = salesUnits.code(product) === "m" ? "м" : "шт.";
      const title = String(product.title || "").replace(/\s+/g, " ").trim().slice(0, 150);
      return [sku, quantity, unit + " · " + title].join("\t");
    }).join("\n");
  }

  function prepareCartSpecification(form) {
    const field = form.elements.namedItem("spec");
    if (!field) return;
    field.addEventListener("input", () => field.setCustomValidity(""));
    if (field.value || new URLSearchParams(location.search).get("from") !== "cart") return;
    const text = cartSpecification();
    const ready = text && text.length <= field.maxLength;
    const hint = document.createElement("p");
    hint.className = ready ? "notice" : "notice notice--error";
    hint.setAttribute("role", "status");
    hint.textContent = ready
      ? "Позиції перенесено з кошика. Перевірте коди та кількість. Зміни в цій формі не вплинуть на кошик."
      : "Не вдалося перенести весь кошик. Перевірте товари або введіть список вручну.";
    if (ready) field.value = text;
    form.querySelector(".form-grid")?.before(hint);
  }

  function cartMarkup(lines){
    if(!lines.length) return `<div class="empty-state"><h2>Кошик порожній</h2><p>Додайте товар з каталогу, щоб перейти до оформлення.</p><a class="button button--primary" href="/catalog">До каталогу</a></div>`;
    return `<div class="cart-layout"><div class="cart-items">${lines.map(([id,q])=>cartLineMarkup(id,q)).join("")}</div><aside class="order-summary"><h2>Разом</h2><dl data-cart-summary>${cartSummaryRows(cartTotals(lines))}</dl><a class="button button--primary" href="/checkout">Перейти до оформлення</a><a class="cart-spec-link" href="/partnership?from=cart#specification">Запросити розрахунок кошика</a></aside></div>`;
  }
  // A quantity change updates its line and the summary in place: rebuilding the list would drop the click on
  // «Перейти до оформлення» that blurs the quantity field. Only a removal (or its «Повернути») rebuilds it.
  function bindCartPage() {
    const view = document.querySelector("[data-cart-view]");
    if (!view) return;
    const clamp = value => Math.min(CART_MAX_QUANTITY, Math.max(1, Math.round(value)));
    const updateSummary = () => { const summary = view.querySelector("[data-cart-summary]"); if (summary) summary.innerHTML = cartSummaryRows(cartTotals(Object.entries(cart()))); };
    const setQuantity = (id, quantity, stepButton) => {
      setCartQuantity(id, quantity);
      const line = view.querySelector(`[data-cart-line="${CSS.escape(id)}"]`);
      if (!line) return;
      const input = line.querySelector("[data-qty-input]");
      input.value = quantity;
      line.querySelector('[data-delta="-1"]').disabled = quantity <= 1;
      line.querySelector('[data-delta="1"]').disabled = quantity >= CART_MAX_QUANTITY;
      // «−» turns disabled at 1 (and «+» at the maximum): the focus moves to the field instead of being lost.
      if (stepButton?.disabled) input.focus();
      line.querySelector(".cart-item__price").innerHTML = cartLinePriceMarkup(linePrice(productById(id)), quantity, productById(id));
      updateSummary();
    };
    const render = () => { view.innerHTML = cartMarkup(Object.entries(cart())); };
    view.addEventListener("click", event => {
      const step = event.target.closest("[data-qty]");
      if (step) { const id = step.dataset.qty; setQuantity(id, clamp((cart()[id] || 1) + Number(step.dataset.delta)), step); return; }
      const remove = event.target.closest("[data-remove]");
      if (!remove) return;
      const id = remove.dataset.remove;
      const quantity = cart()[id];
      const position = Object.keys(cart()).indexOf(id);
      const savedPosition = Object.keys(savedCart()).indexOf(id);
      setCartQuantity(id, 0);
      render();
      const removeButtons = view.querySelectorAll("[data-remove]");
      (removeButtons[Math.min(position, removeButtons.length - 1)] || view.querySelector(".empty-state a"))?.focus();
      toast("Товар видалено з кошика", { label: "Повернути", action: () => {
        const entries = Object.entries(savedCart()).filter(([entryId]) => entryId !== id);
        entries.splice(Math.max(0, Math.min(savedPosition, entries.length)), 0, [id, quantity]);
        saveCart(Object.fromEntries(entries));
        trackCartChange(id, quantity);
        render();
        view.querySelector(`[data-remove="${CSS.escape(id)}"]`)?.focus();
      } });
    });
    view.addEventListener("change", event => {
      const input = event.target.closest("[data-qty-input]");
      if (!input) return;
      const id = input.dataset.qtyInput;
      const value = Number(input.value);
      setQuantity(id, value >= 1 ? clamp(value) : cart()[id] || 1);
    });
  }

  // Promo code applied on /checkout ({ code, discount }); the server checks it again with the order.
  let checkoutPromo = null;
  function checkoutItemsMarkup(lines) {
    return `<ul class="checkout-items">${lines.map(([id, q]) => {
      const p = productById(id);
      const price = linePrice(p);
      // Only the title is clamped: the quantity line under it always stays visible.
      return `<li><a class="checkout-item" href="${productUrl(p)}"><span class="checkout-item__image"><img src="${escapeHtml(p.image)}" alt="" loading="lazy"></span><span class="checkout-item__name"><span class="checkout-item__title">${escapeHtml(p.title)}</span><small>${salesUnits.quantityLabel(q, p)}${price === null ? "" : ` × ${salesUnits.price(price, p, money)}`}</small></span><strong>${price === null ? "за запитом" : money(price * q)}</strong></a></li>`;
    }).join("")}</ul>`;
  }
  // Whole hryvnias, rounded once: «Товари − Знижка = Разом» adds up as shown (1 235 − 124 = 1 111).
  function checkoutTotalsRows(totals) {
    const itemsTotal = Math.round(totals.total);
    const discount = checkoutPromo ? Math.min(Math.round(Number(checkoutPromo.discount) || 0), itemsTotal) : 0;
    const due = { ...totals, total: Math.max(0, itemsTotal - discount) };
    return (checkoutPromo ? `<div><dt>Товари, ${totals.quantityLabel}</dt><dd>${money(itemsTotal)}</dd></div><div class="order-summary__discount"><dt>Знижка · ${escapeHtml(checkoutPromo.code)}</dt><dd>−${money(discount)}</dd></div>` : "")
      + `<div class="order-summary__total"><dt>Разом</dt><dd>${totalLabel(due)}</dd></div>`;
  }
  function renderCheckout(){
    const lines=Object.entries(cart());
    const totals=cartTotals(lines);
    const online=Boolean(window.sofievkaCrm?.available);
    const settings=siteSettings()||window.sofievkaSiteSettings?.defaults;
    const checkoutSettings=settings.checkout;
    const deliveryMethods=checkoutSettings.deliveryMethods.filter(method=>method.enabled!==false&&["carrier","pickup"].includes(method.id));
    const pickupStores=deliveryMethods.some(method=>method.id==="pickup")?settings.stores.filter(store=>store.pickup!==false):[];
    if(!lines.length) return hero("Оформлення","Оформлення замовлення","Додайте товари до кошика, щоб оформити замовлення.",true)+`<section class="page-section page-section--shop"><div class="container">${cartMarkup([])}</div></section>`;
    const combobox=(id,name,label,attributes)=>`<div class="field np-field"><label for="checkout-${id}">${label}</label><input id="checkout-${id}" name="${name}" ${attributes} autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="checkout-${id}-options"><ul class="np-options" id="checkout-${id}-options" role="listbox" aria-label="${label}" hidden></ul></div>`;
    return hero("Оформлення","Оформлення замовлення","Залиште контакти — менеджер перевірить наявність, уточнить доставку й підтвердить замовлення. Оплата після підтвердження.",true)+`<section class="page-section page-section--shop"><div class="container checkout-layout"><form class="checkout-form" data-checkout novalidate>
      ${online?"":`<div class="notice"><strong>Онлайн-оформлення тимчасово недоступне.</strong> Зателефонуйте нам — менеджер оформить замовлення.</div>`}
      <div class="notice notice--error" data-checkout-error role="alert" hidden></div>
      <p class="checkout-account" data-checkout-account hidden></p>
      <section class="form-section"><h2>1. Контактні дані</h2><div class="form-grid">
        <label class="field"><span>Ім’я та прізвище</span><input name="name" autocomplete="name" required minlength="2" maxlength="160"></label>
        <label class="field"><span>Телефон</span><input name="phone" type="tel" autocomplete="tel" required placeholder="+38 (0__) ___ __ __" inputmode="tel" maxlength="24"></label>
        <label class="field field--full"><span>Email <small>(необов’язково)</small></span><input name="email" type="email" autocomplete="email" maxlength="254"></label>
      </div></section>
      <section class="form-section"><h2>2. Отримання</h2><div class="choice-list">
        ${deliveryMethods.map((method,index)=>`<label class="choice"><input type="radio" name="delivery" value="${escapeHtml(method.id)}" ${index===0?"checked":""}><span><strong>${escapeHtml(method.title)}</strong><small>${escapeHtml(method.description||"")}</small></span></label>`).join("")}
      </div><div class="form-grid" data-carrier-fields style="margin-top:18px">
        ${combobox("city","city","Населений пункт",'data-np-city maxlength="120" required placeholder="Почніть вводити назву"')}
        ${combobox("branch","deliveryPoint","Відділення або поштомат Нової пошти",'data-np-branch maxlength="240" placeholder="Номер або вулиця"')}
        <p class="np-hint field--full" data-np-hint hidden></p>
      </div>${pickupStores.length?`<div class="form-grid" data-pickup-fields style="margin-top:18px" hidden>
        ${pickupStores.length===1
          ? `<div class="field field--full"><span>Адреса самовивозу</span><strong>${escapeHtml(pickupStores[0].address)}</strong><input type="hidden" name="pickupStore" value="${escapeHtml(pickupStores[0].address)}"></div>`
          : `<label class="field field--full"><span>Магазин самовивозу</span><select name="pickupStore">${pickupStores.map(store=>`<option value="${escapeHtml(store.address)}">${escapeHtml(store.address)}</option>`).join("")}</select></label>`}
      </div>`:""}</section>
      <section class="form-section"><h2>3. Оплата</h2><div class="choice-list">
        <label class="choice"><input type="radio" name="payment" value="after_confirmation" checked><span><strong>${escapeHtml(checkoutSettings.paymentTitle)}</strong><small>${escapeHtml(checkoutSettings.paymentDescription)}</small></span></label>
        <label class="choice"><input type="radio" name="payment" value="bank_transfer"><span><strong>За рахунком</strong><small>Надішлемо реквізити після підтвердження замовлення.</small></span></label>
        <label class="choice" data-payment-delivery="carrier"><input type="radio" name="payment" value="cash_on_delivery"><span><strong>При отриманні</strong><small>Менеджер підтвердить можливість післяплати для цих товарів.</small></span></label>
        <label class="choice" data-payment-delivery="pickup"><input type="radio" name="payment" value="cash_on_pickup"><span><strong>У магазині при самовивозі</strong></span></label>
      </div>
        <div class="checkout-promo" data-promo hidden><label for="checkout-promo">Промокод</label><div class="checkout-promo__row"><input id="checkout-promo" data-promo-input autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="40" placeholder="Якщо маєте промокод"><button class="button button--secondary" type="button" data-promo-apply>Застосувати</button></div><p class="checkout-promo__status" data-promo-status role="status" aria-live="polite"></p></div>
        <label class="field" style="margin-top:18px"><span>Коментар</span><textarea name="comment" maxlength="4000" placeholder="Питання щодо сумісності, доставки або документів"></textarea></label>
      </section>
      <label class="checkout-hp" aria-hidden="true" style="position:absolute;left:-10000px;width:1px;height:1px;overflow:hidden">Website<input name="website" tabindex="-1" autocomplete="off"></label>
      <button class="button button--primary" type="submit" data-checkout-submit ${online?"":"disabled"}>Підтвердити замовлення</button>
      <p class="checkout-legal">Натискаючи кнопку, ви погоджуєтесь на обробку контактних даних для виконання замовлення. <a href="/privacy">Політика конфіденційності</a></p>
    </form><aside class="order-summary checkout-summary"><h2>Ваше замовлення</h2>${checkoutItemsMarkup(lines)}<dl data-checkout-totals>${checkoutTotalsRows(totals)}</dl>${totals.unpriced?`<p class="order-summary__note">Ціну позицій «за запитом» менеджер повідомить під час підтвердження.</p>`:""}<a href="/cart">← Повернутися до кошика</a></aside></div></section>`;
  }
  function renderOrderSuccess(result){
    const number = escapeHtml(result?.number ?? "");
    return `<div class="empty-state checkout-success" tabindex="-1"><p class="page-kicker">Замовлення прийнято</p><h2>№ ${number}</h2><p>Дякуємо! Менеджер зателефонує найближчим часом у робочий час, щоб підтвердити наявність, доставку й оплату.</p>${result?.hasUnpricedItems?`<p>Ціну позицій «за запитом» повідомимо під час дзвінка.</p>`:""}${window.sofievkaAccount?.currentUser()?`<p><a href="/account?order=${encodeURIComponent(result?.number??"")}">Стежити за статусом у кабінеті →</a></p>`:""}<a class="button button--primary" href="/catalog">Повернутися до каталогу</a></div>`;
  }
  // Signed-in customers: contacts and delivery come from the profile; only empty fields are filled.
  async function prefillCheckout(form){
    const hint=form.querySelector("[data-checkout-account]");
    const account=await accountClient();
    if(!hint||!account?.available) return;
    const user=account.currentUser();
    if(!user){ hint.innerHTML=`Маєте кабінет? <a href="/account?next=${encodeURIComponent("/checkout")}">Увійдіть</a>, щоб замовлення збереглося в історії, а контакти підставилися автоматично.`; hint.hidden=false; return; }
    hint.innerHTML=`Ви увійшли як <strong>${escapeHtml(user.email)}</strong> — замовлення з’явиться в <a href="/account">особистому кабінеті</a>.`;
    hint.hidden=false;
    const fill=(name,value)=>{ const input=form.elements[name]; if(input&&!input.value&&value) input.value=value; };
    fill("email",user.email);
    try{
      const profile=(await account.getAccount())?.profile;
      fill("name",profile?.name); fill("phone",profile?.phone); fill("city",profile?.deliveryCity); fill("deliveryPoint",profile?.deliveryPoint);
    }catch(error){ if(!account.currentUser()) hint.hidden=true; }
  }
  function bindCheckout(){
    const form=document.querySelector("[data-checkout]");
    if(!form) return;
    window.sofievkaSiteSettings?.trackCommerce?.("begin_checkout", Object.entries(cart()).map(([id, quantity]) => ({ product: productById(id), quantity })));
    const carrierFields=form.querySelector("[data-carrier-fields]");
    const pickupFields=form.querySelector("[data-pickup-fields]");
    // With a carrier the city is required (AUD-061); hidden fields are never required.
    // .form-grid sets display:grid, which beats the hidden attribute, so the display is set here too.
    const showFields=(node,visible)=>{ if(!node) return; node.hidden=!visible; node.style.display=visible?"":"none"; };
    const syncDelivery=()=>{
      const method=form.querySelector('input[name="delivery"]:checked')?.value;
      showFields(carrierFields,method==="carrier");
      for(const name of ["city","deliveryPoint"]){ const field=form.elements[name]; if(field) field.required=method==="carrier"; }
      showFields(pickupFields,method==="pickup");
      for (const label of form.querySelectorAll("[data-payment-delivery]")) {
        const input=label.querySelector("input");
        input.disabled=label.dataset.paymentDelivery!==method;
        showFields(label,!input.disabled);
        if (input.disabled && input.checked) form.elements.payment.value="after_confirmation";
      }
    };
    form.querySelectorAll('input[name="delivery"]').forEach(input=>input.addEventListener("change",syncDelivery));
    syncDelivery();
    prefillCheckout(form);
    // Nova Poshta settlement and branch pickers; without them the two fields stay plain text inputs.
    loadScript("/nova-poshta.js?v=20261125-np-1").then(()=>window.sofievkaNovaPoshta?.bind({ city:form.querySelector("[data-np-city]"), branch:form.querySelector("[data-np-branch]"), hint:form.querySelector("[data-np-hint]") })).catch(error=>console.error("Nova Poshta pickers failed to load",error));
    const promo=bindCheckoutPromo(form);
    const errorBox=form.querySelector("[data-checkout-error]");
    const submit=form.querySelector("[data-checkout-submit]");
    const setBusy=busy=>{ submit.disabled=busy; if(busy) submit.setAttribute("aria-busy","true"); else submit.removeAttribute("aria-busy"); submit.textContent=busy?"Надсилаємо…":"Підтвердити замовлення"; };
    form.addEventListener("submit",async event=>{
      event.preventDefault();
      if(submit.disabled) return;
      errorBox.hidden=true;
      const data=new FormData(form);
      const phoneDigits=String(data.get("phone")||"").replace(/\D/g,"");
      const phoneInput=form.querySelector('input[name="phone"]');
      phoneInput.setCustomValidity(phoneDigits.length>=9&&phoneDigits.length<=15?"":"Вкажіть номер телефону, наприклад 067 123 45 67");
      const cityInput=form.elements.city;
      cityInput?.setCustomValidity(cityInput.required&&!String(cityInput.value||"").trim()?"Вкажіть населений пункт":"");
      const branchInput=form.elements.deliveryPoint;
      branchInput?.setCustomValidity(branchInput.required&&!String(branchInput.value||"").trim()?"Оберіть відділення Нової пошти або впишіть адресу":"");
      if(!form.reportValidity()) return;
      const delivery=data.get("delivery");
      const items=Object.entries(cart()).map(([id,quantity])=>({id,quantity}));
      if(!items.length){ errorBox.textContent="Кошик порожній."; errorBox.hidden=false; return; }
      setBusy(true);
      // A code typed but not applied (or still being checked) is checked now; a code that does not work stops the order.
      if(promo&&!(await promo.ready())){ setBusy(false); return; }
      try{
        const result=await window.sofievkaCrm.submitOrder({
          name:data.get("name"), phone:data.get("phone"), email:data.get("email"),
          delivery, paymentMethod:data.get("payment"), city:data.get("city"), deliveryPoint:data.get("deliveryPoint"), pickupStore:delivery==="pickup"?data.get("pickupStore"):undefined,
          comment:data.get("comment"), website:data.get("website"), items,
          ...(checkoutPromo?{ promoCode:checkoutPromo.code }:{})
        });
        window.sofievkaSiteSettings?.trackCommerce?.("purchase", items.map(({ id, quantity }) => ({ product: productById(id), quantity })), result);
        saveCart({});
        checkoutPromo=null;
        const container=form.closest(".checkout-layout");
        container.innerHTML=renderOrderSuccess(result);
        container.querySelector(".checkout-success")?.focus();
        window.scrollTo({top:0,behavior:"smooth"});
      }catch(error){
        // The server no longer accepts the code (used up, expired): no order was created, the discount is taken off.
        if(error?.code==="promo"){ if(promo) promo.reject(error.message); else checkoutPromo=null; }
        errorBox.textContent=error?.message||"Не вдалося надіслати замовлення. Спробуйте ще раз.";
        errorBox.hidden=false;
        errorBox.scrollIntoView({block:"center",behavior:"smooth"});
        setBusy(false);
      }
    });
  }
  // Promo code: the field shows only while the shop has active codes (crm_check_promo_code answers
  // { available }); the discount comes from the server for the items in the cart, never from the page.
  // Returns { ready, reject } for the order form (null without the field).
  function bindCheckoutPromo(form){
    const box=form.querySelector("[data-promo]");
    const crm=window.sofievkaCrm;
    if(!box||!crm?.checkPromo) return null;
    const input=box.querySelector("[data-promo-input]");
    const apply=box.querySelector("[data-promo-apply]");
    const status=box.querySelector("[data-promo-status]");
    const items=()=>Object.entries(cart()).map(([id,quantity])=>({id,quantity}));
    const updateTotals=()=>{ const totals=document.querySelector("[data-checkout-totals]"); if(totals) totals.innerHTML=checkoutTotalsRows(cartTotals(Object.entries(cart()))); };
    const show=(text,kind)=>{ status.textContent=text||""; status.className=`checkout-promo__status${kind?` is-${kind}`:""}`; };
    const setApplied=promo=>{
      checkoutPromo=promo;
      input.readOnly=Boolean(promo);
      apply.textContent=promo?"Прибрати":"Застосувати";
      updateTotals();
    };
    crm.checkPromo({ code:"", items:[] }).then(result=>{ if(result?.available) box.hidden=false; }).catch(()=>{});
    // The running check resolves to true when the code got applied; the field is read-only meanwhile.
    let checking=null;
    const check=()=>{
      if(checking) return checking;
      const code=input.value.trim();
      if(!code){ show("Введіть промокод.","error"); input.focus(); return Promise.resolve(false); }
      apply.disabled=true; input.readOnly=true; input.setAttribute("aria-busy","true"); show("Перевіряємо…");
      checking=(async()=>{
        try{
          const result=await crm.checkPromo({ code, items:items() });
          if(result?.valid){
            input.value=result.code;
            setApplied({ code:result.code, discount:Number(result.discount)||0 });
            show(`Знижку застосовано: ${result.kind==="percent"?`${Number(result.value)}%`:money(result.value)} — −${money(result.discount)}.`,"ok");
            return true;
          }
          setApplied(null); show(result?.message||"Такого промокоду немає або він уже не діє.","error");
          return false;
        }catch(error){ setApplied(null); show(error?.message||"Не вдалося перевірити промокод. Спробуйте ще раз.","error"); return false; }
        finally{ apply.disabled=false; input.removeAttribute("aria-busy"); checking=null; }
      })();
      return checking;
    };
    apply.addEventListener("click",()=>{
      if(checking) return;
      if(checkoutPromo){ setApplied(null); input.value=""; show(""); input.focus(); return; }
      check();
    });
    // Enter only applies a code (only the button removes it) and does nothing while a check is running.
    input.addEventListener("keydown",event=>{ if(event.key!=="Enter") return; event.preventDefault(); if(!checking&&!checkoutPromo) check(); });
    return {
      // Before the order is sent: a typed but not applied code is checked (a running check is awaited); false stops
      // the order with the message under the field.
      async ready(){
        if(box.hidden) return true;
        let ok=checking?await checking:null;
        if(checkoutPromo||!input.value.trim()) return true;
        if(ok===null) ok=await check();
        if(!ok) input.focus();
        return ok;
      },
      // crm_submit_order refused the applied code: no discount, the field editable again, the reason under it.
      reject(message){ setApplied(null); show(message||"Промокод більше не діє.","error"); }
    };
  }
  // Generic lead form: [data-lead-form="contact|partner_spec|callback"].
  function bindLeadForms(){
    document.querySelectorAll("[data-lead-form]").forEach(form=>{
      if(form.dataset.leadBound) return;
      form.dataset.leadBound="1";
      prepareCartSpecification(form);
      const errorBox=form.querySelector("[data-lead-error]");
      const submit=form.querySelector('[type="submit"]');
      const idleLabel=submit?.textContent;
      if(!window.sofievkaCrm?.available && submit){ submit.disabled=true; if(errorBox){ errorBox.textContent="Онлайн-відправлення тимчасово недоступне. Зателефонуйте або напишіть нам."; errorBox.hidden=false; } }
      form.addEventListener("submit",async event=>{
        event.preventDefault();
        if(errorBox) errorBox.hidden=true;
        const data=new FormData(form);
        const phoneDigits=String(data.get("phone")||"").replace(/\D/g,"");
        const phoneInput=form.querySelector('input[name="phone"]');
        phoneInput?.setCustomValidity(phoneDigits.length>=9&&phoneDigits.length<=15?"":"Вкажіть номер телефону, наприклад 067 123 45 67");
        if(!form.reportValidity()) return;
        const spec=String(data.get("spec")||"");
        const specInput = form.elements.namedItem("spec");
        if (specInput && spec.split(/\r?\n/).filter(line => line.trim()).length > 200) {
          specInput.setCustomValidity("Можна надіслати до 200 позицій за один раз.");
          specInput.reportValidity();
          return;
        }
        if(submit){ submit.disabled=true; submit.setAttribute("aria-busy","true"); submit.textContent="Надсилаємо…"; }
        try{
          const result=await window.sofievkaCrm.submitLead({
            type:form.dataset.leadForm, name:data.get("name"), phone:data.get("phone"), email:data.get("email"),
            company:data.get("company"), subject:data.get("subject"), message:data.get("message"),
            specLines:spec?window.sofievkaCrm.parseSpecLines(spec):[], pageUrl:(location.pathname+location.search).slice(0,500), website:data.get("website")
          });
          form.innerHTML=`<div class="lead-success" tabindex="-1" role="status"><p class="page-kicker">Звернення № ${escapeHtml(result?.number??"")}</p><h3>Дякуємо, ми отримали ваш запит</h3><p>Менеджер зв’яжеться з вами найближчим часом у робочий час.</p></div>`;
          form.querySelector(".lead-success")?.focus();
        }catch(error){
          if(errorBox){ errorBox.textContent=error?.message||"Не вдалося надіслати. Спробуйте ще раз."; errorBox.hidden=false; }
          if(submit){ submit.disabled=false; submit.removeAttribute("aria-busy"); submit.textContent=idleLabel; }
        }
      });
    });
  }
  function prefillProductRequest() {
    const requested = new URLSearchParams(location.search).get("product");
    const form = document.querySelector('[data-lead-form="contact"]');
    const message = form?.querySelector('textarea[name="message"]');
    if (!message || message.value) return;
    const intent = new URLSearchParams(location.search).get("intent");
    if (!requested && intent === "selection") {
      message.value = "Прошу допомогти з підбором обладнання. ";
      document.querySelector("#contact-form")?.scrollIntoView({ block: "start" });
      return;
    }
    if (!requested) return;
    const product = productById(requested) || PRODUCTS.find(item => item.sku === requested) || null;
    const code = product ? displaySku(product) : requested;
    const name = product ? `${product.title}${code ? ` (код ${code})` : ""}` : `товар з кодом ${code}`;
    message.value = intent === "match" ? `Прошу підібрати сумісні комплектуючі або аналог для ${name}.` : `Прошу уточнити ціну й наявність товару ${name}.`;
    form.querySelector(".form-section > p")?.insertAdjacentHTML("afterend", product
      ? `<p class="lead-product">Запит щодо товару: <a href="${productUrl(product)}">${escapeHtml(product.title)}</a></p>`
      : `<p class="lead-product">Запит щодо товару з кодом ${escapeHtml(code)}</p>`);
    document.querySelector("#contact-form")?.scrollIntoView({ block: "start" });
  }
  function leadFormFields({ company=false, subject=false, spec=false, messageLabel="Ваш запит", messageRequired=true, submitLabel="Надіслати" }={}){
    return `<div class="notice notice--error" data-lead-error role="alert" hidden></div>
      <div class="form-grid">
        <label class="field"><span>Ім’я</span><input name="name" autocomplete="name" required minlength="2" maxlength="160"></label>
        <label class="field"><span>Телефон</span><input name="phone" type="tel" autocomplete="tel" inputmode="tel" required maxlength="24" placeholder="+38 (0__) ___ __ __"></label>
        ${company?`<label class="field"><span>Компанія <small>(необов’язково)</small></span><input name="company" autocomplete="organization" maxlength="200"></label>`:""}
        <label class="field${company?"":" field--full"}"><span>Email <small>(необов’язково)</small></span><input name="email" type="email" autocomplete="email" maxlength="254"></label>
        ${subject?`<label class="field field--full"><span>Об’єкт або тема</span><input name="subject" maxlength="240" placeholder="Наприклад, котельня ЖК «Сонячний»"></label>`:""}
        ${spec?`<label class="field field--full"><span>Позиції: код і кількість, кожна з нового рядка</span><textarea name="spec" rows="6" maxlength="20000" placeholder="UPS 25-60 180 4&#10;MO550MECOSTD 2"></textarea></label>`:""}
        <label class="field field--full"><span>${messageLabel}</span><textarea name="message" maxlength="8000" ${messageRequired?"required":""}></textarea></label>
      </div>
      <label aria-hidden="true" style="position:absolute;left:-10000px;width:1px;height:1px;overflow:hidden">Website<input name="website" tabindex="-1" autocomplete="off"></label>
      <button class="button button--primary" type="submit">${submitLabel}</button>
      <p class="checkout-legal">Надсилаючи форму, ви погоджуєтесь на обробку контактних даних для відповіді на звернення. <a href="/privacy">Політика конфіденційності</a></p>`;
  }
  function renderFavorites(){ const selected=favorites().map(productById).filter(Boolean); return hero("Збережене","Обрані товари","Зберігайте моделі для порівняння або майбутньої консультації.",true)+`<section class="page-section"><div class="container">${selected.length?`<div class="catalog-products">${selected.map(productCard).join("")}</div>`:`<div class="empty-state"><h2>Поки нічого не збережено</h2><p>Позначте серцем потрібні товари — вони з’являться тут.</p><a class="button button--primary" href="/catalog">Перейти до каталогу</a></div>`}</div></section>`; }
  // Customer account: account-page.js renders sign-in / orders / profile into [data-account-root].
  function renderAccount(){ return hero("Профіль","Особистий кабінет","Замовлення, їхні статуси, повторні покупки та контакти для швидкого оформлення.",true)+`<section class="page-section account-page"><div class="container" data-account-root><p class="account-loading" role="status">Завантажуємо кабінет…</p></div></section>`; }
  function loadAccountScripts(){
    return ensureSalesUnits().then(accountClient).then(()=>window.sofievkaAccountPage?null:new Promise(resolve=>{const script=document.createElement("script");script.src="/account-page.js?v=20261002-account-1";script.onload=resolve;script.onerror=resolve;document.head.append(script);}));
  }
  // customer-account.js is added to every page by the build (deferred); wait for it, load it only if missing.
  function accountClient(){
    const ready=document.readyState==="loading"?new Promise(resolve=>document.addEventListener("DOMContentLoaded",resolve,{once:true})):Promise.resolve();
    return ready.then(()=>window.sofievkaAccount||new Promise(resolve=>{const script=document.createElement("script");script.src="/customer-account.js?v=20261002-account-1";script.onload=()=>resolve(window.sofievkaAccount||null);script.onerror=()=>resolve(null);document.head.append(script);}));
  }
  async function bindAccountPage(){
    const container=document.querySelector("[data-account-root]");
    if(!container) return;
    await loadAccountScripts();
    if(!window.sofievkaAccountPage){ container.innerHTML=`<div class="empty-state"><h2>Не вдалося відкрити кабінет</h2><p>Оновіть сторінку або спробуйте пізніше.</p></div>`; return; }
    window.sofievkaAccountPage.mount(container,{ escapeHtml, money, toast, updateCounts });
    window.sofievkaAccount?.decorateHeader(document);
  }

  function bindGlobal(){
    const toggle=document.querySelector("[data-page-menu]");
    const menu=document.querySelector("#page-catalog-menu");
    window.sofievkaCatalogUI?.bindMenu({toggle,menu});
    window.sofievkaCatalogUI?.bindSearch(document.querySelector("[data-search]"));
    document.querySelector("[data-history-back]")?.addEventListener("click",()=>history.back());
    document.addEventListener("click",e=>{
      const add=e.target.closest("[data-add]");
      if(add){
        const qty=add.closest("[data-pdp-purchase], .pdp-mobile-buybar")?Number(document.querySelector("[data-product-qty]")?.value||1):1;
        addToCart(add.dataset.add,qty);
        const quantity=cart()[add.dataset.add]||qty;
        document.querySelectorAll(`[data-add="${CSS.escape(add.dataset.add)}"]`).forEach(button=>{
          button.classList.add("is-in-cart");
          const label = button.querySelector("[data-buy-label]") || button;
          label.textContent=`У кошику · ${salesUnits.quantityLabel(quantity, productById(add.dataset.add))}`;
          button.setAttribute("aria-label",`У кошику ${salesUnits.quantityLabel(quantity, productById(add.dataset.add))} Додати ще`);
        });
      }
      const fav=e.target.closest("[data-favorite]");
      if(fav){
        const active=toggleFavorite(fav.dataset.favorite);
        fav.classList.toggle("is-active",active);
        fav.setAttribute("aria-pressed",String(active));
        fav.setAttribute("aria-label",active?"Видалити з обраного":"Додати в обране");
        const label=fav.querySelector("span");
        if(label) label.textContent=active?"В обраному":"В обране";
      }
      const compare=e.target.closest("[data-compare]");
      if(compare){
        const active=toggleCompare(compare.dataset.compare);
        compare.classList.toggle("is-active",active);
        compare.setAttribute("aria-pressed",String(active));
        compare.setAttribute("aria-label",active?"Видалити з порівняння":"Додати до порівняння");
        const label=compare.querySelector("span");
        if(label) label.textContent=active?"У порівнянні":"Порівняти";
      }
    });
    updateCounts();
  }
  function updateCounts(){ const summary=salesUnits.basket(Object.entries(cart()).map(([id,quantity])=>({product:productById(id),quantity}))); document.querySelectorAll("[data-cart-count]").forEach(x=>x.textContent=summary.count); document.querySelectorAll("[data-cart]").forEach(x=>x.setAttribute("aria-label",`Кошик, ${summary.label}`)); document.querySelectorAll("[data-fav-count]").forEach(x=>x.textContent=favorites().length); }
  function bindPage(name){ if(name==="catalog"){const params=new URLSearchParams(location.search);let category=params.get("category")||"all";const query=(params.get("q")||"").toLocaleLowerCase("uk");const pills=[...document.querySelectorAll("[data-category]")];const render=()=>{const brands=[...document.querySelectorAll("[data-brand-filter]:checked")].map(x=>x.value);const result=PRODUCTS.filter(p=>(category==="all"||p.category===category)&&(!brands.length||brands.includes(p.brand))&&(!query||`${p.brand} ${p.model} ${p.code}`.toLocaleLowerCase("uk").includes(query)));document.querySelector("[data-catalog-products]").innerHTML=result.length?result.map(productCard).join(""):`<div class="catalog-empty"><h2>Нічого не знайдено</h2><p>Спробуйте іншу категорію або очистіть фільтри.</p></div>`;document.querySelector("[data-result-count]").textContent=result.length;pills.forEach(b=>b.classList.toggle("is-active",b.dataset.category===category));};pills.forEach(b=>b.addEventListener("click",()=>{category=b.dataset.category;render();}));document.querySelectorAll("[data-brand-filter]").forEach(x=>x.addEventListener("change",render));document.querySelector("[data-filter-toggle]")?.addEventListener("click",()=>document.querySelector("[data-filter]")?.classList.toggle("is-open"));render();}
    if(name==="cart") bindCartPage();
    if(name==="checkout") bindCheckout();
    if(name==="account") bindAccountPage();
    bindLeadForms(); }
  function siteNavLink(href, label, pages) {
    const active = pages.includes(page);
    return `<a href="${href}"${active ? ' class="is-active" aria-current="page"' : ""}>${label}</a>`;
  }

  // Header and footer menus are edited in /admin/menus: these built-in links are the first paint and
  // fallback; site-settings.js (applyHooks) swaps in the saved menus through the data-site-* hooks.
  function siteNavMarkup(className = "site-nav") {
    return `<nav class="${className}" aria-label="Основна навігація"><div class="container ${className}__inner" data-site-header-menu>${[
      siteNavLink("/about", "Про нас", ["about"]),
      siteNavLink("/solutions", "Рішення", ["solutions"]),
      siteNavLink("/installation", "Монтаж", ["installation"]),
      siteNavLink("/service-center", "Сервіс", ["service-center"]),
      siteNavLink("/delivery", "Доставка й оплата", ["delivery"]),
      siteNavLink("/contact", "Контакти", ["contact"])
    ].join("")}</div></nav>`;
  }

  function headerExtended() {
    const searchQuery = page === "search" ? (new URLSearchParams(location.search).get("q") || "") : "";
    return `<a class="skip-link" href="#main">Перейти до основного вмісту</a>
      <div class="utility-bar"><div class="container utility-bar__inner"><p data-site-primary-address>с. Софіївська Борщагівка, вул. Київська, 3</p><ul aria-label="Переваги магазину"><li>Доставка по Україні</li><li>Офіційна продукція з гарантією</li></ul><div class="utility-bar__contact"><a href="tel:+380503582284" data-site-primary-phone>+38 (050) 358-22-84</a><span data-site-primary-hours>Пн–Пт 9:00–18:00, Сб 9:00–14:00</span></div></div></div>
      <header class="site-header" data-page-header>${siteNavMarkup()}<div class="container site-header__inner">
        <a class="brand" href="/" aria-label="Софіївка, головна"><img src="/assets/logo-sofievka-transparent.png" width="1942" height="809" alt="Софіївка"></a>
        <div class="catalog-navigation"><button class="catalog-button" type="button" data-page-menu aria-expanded="false" aria-controls="page-catalog-menu" aria-haspopup="true" aria-label="Відкрити каталог і меню"><span class="catalog-button__icon" aria-hidden="true"><svg viewBox="0 0 24 24"><g class="catalog-button__grid"><rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/></g><path class="catalog-button__close" d="M6.5 6.5l11 11M17.5 6.5l-11 11"/></svg></span><span class="catalog-button__mark" aria-hidden="true"><i></i><i></i><i></i></span>Каталог</button>
        <nav class="catalog-menu" id="page-catalog-menu" hidden aria-label="Каталог товарів">${window.sofievkaCatalogUI?.megaMenu() || `<div class="catalog-menu__panel"><a class="catalog-menu__all" href="/catalog">Увесь каталог <span aria-hidden="true">→</span></a></div>`}<div class="catalog-menu__support"><a href="/about">Про нас</a><a href="/delivery">Доставка</a><a href="/delivery#payment">Оплата</a><a href="/blog">Блог</a><a href="/installation">Монтаж</a><a href="/service-center">Сервіс</a><a href="/contact">Контакти</a></div></nav></div>
        <form class="search" data-search action="/search" role="search"><label class="sr-only" for="page-search">Пошук товарів, брендів і категорій</label><input id="page-search" name="q" type="search" value="${escapeHtml(searchQuery)}" autocomplete="off" placeholder="Назва, бренд, модель або артикул" aria-controls="page-search-results" aria-expanded="false"><button type="submit" aria-label="Знайти"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg></button><div class="search-results" id="page-search-results" aria-live="polite" hidden></div></form>
        <div class="header-actions"><a class="header-action" href="/account" data-account-link aria-label="Увійти до особистого кабінету"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/></svg><span class="header-action__label" data-account-label>Увійти</span></a><a class="header-action" href="/favorites" data-favorites aria-label="Обране"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78Z"/></svg><span class="header-action__label">Обране</span><span class="header-action__count" data-fav-count>0</span></a><a class="header-action" href="/cart" data-cart aria-label="Кошик"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h2l2.2 10.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.6L20 7H6"/><circle cx="10" cy="20" r="1"/><circle cx="18" cy="20" r="1"/></svg><span class="header-action__label">Кошик</span><span class="header-action__count" data-cart-count>0</span></a></div>
      </div></header>`;
  }

  // Both stores in every footer (phone, address, hours) from site settings; the same markup as the
  // homepage footer, and site-settings.js repaints [data-site-footer-contacts] when the settings change.
  // The section starts open so the phone is visible on phones without tapping.
  function footerContactsMarkup() {
    const settings = siteSettings() || window.sofievkaSiteSettings?.defaults;
    const stores = (settings?.stores || []).filter(store => store && (store.address || store.phones?.length));
    if (!stores.length) return "";
    const phoneHref = window.sofievkaSiteSettings?.phoneHref || (phone => `tel:+${String(phone || "").replace(/\D/g, "").replace(/^0/, "380")}`);
    const storeMarkup = store => `<p class="footer__store"><strong>${escapeHtml(store.title || store.city || "")}</strong>${store.address ? `<br>${escapeHtml(store.address)}` : ""}${(store.phones || []).map(phone => `<br><a href="${escapeHtml(phoneHref(phone))}">${escapeHtml(phone)}</a>`).join("")}${store.hours?.length ? `<br>${escapeHtml(store.hours.join(", "))}` : ""}</p>`;
    return `<div class="footer__section is-open" data-footer-section><button class="footer__toggle" type="button" aria-expanded="true"><span>Контакти</span><b aria-hidden="true">−</b></button><div class="footer__links" data-site-footer-contacts>${stores.map(storeMarkup).join("")}</div></div>`;
  }
  function footerSection(title, links) {
    return `<nav class="footer__section" aria-label="${title} у підвалі" data-footer-section><button class="footer__toggle" type="button" aria-expanded="false"><span>${title}</span><b aria-hidden="true">+</b></button><div class="footer__links">${links}</div></nav>`;
  }
  function footerExtended() {
    const footerCatalogLinks = (window.sofievkaCatalog?.activeSections || []).map(section =>
      `<a href="${escapeHtml(window.sofievkaCatalog.sectionUrl(section.id))}">${escapeHtml(section.shortTitle || section.name)}</a>`
    ).join("") || `<a href="/catalog/heating">Опалення</a><a href="/catalog/water-supply">Водопостачання</a><a href="/catalog/water-treatment">Водопідготовка</a><a href="/catalog/sewerage">Каналізація</a><a href="/catalog/smart-home">Розумний будинок</a><a href="/catalog/climate">Клімат</a>`;
    return `<footer class="footer"><div class="container footer__grid">${footerSection("Каталог", footerCatalogLinks)}<div class="footer__menu" data-site-footer-menu="accordion">${footerSection("Послуги", `<a href="/installation">Монтаж</a><a href="/service-center">Сервісний центр</a><a href="/solutions">Комплексні рішення</a><a href="/partnership">Для монтажників</a>`)}${footerSection("Покупцям", `<a href="/delivery">Доставка</a><a href="/delivery#payment">Оплата</a><a href="/warranty">Гарантія</a><a href="/returns">Обмін і повернення</a><a href="/account">Особистий кабінет</a>`)}${footerSection("Компанія", `<a href="/about">Про нас</a><a href="/brands">Бренди</a><a href="/contact">Контакти та графік</a><a href="/partnership">Надіслати специфікацію</a><a href="/faq">Часті запитання</a>`)}</div>${footerContactsMarkup()}</div><div class="container footer__bottom"><span>© 2026 Торговий дім «Софіївка»</span><div class="footer__bottom-meta"><div class="footer__socials" aria-hidden="true"><span class="footer__social" title="Instagram"><svg viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="17" height="17" rx="4"></rect><circle cx="12" cy="12" r="4"></circle><circle cx="17.5" cy="6.5" r="1"></circle></svg></span><span class="footer__social" title="Facebook"><svg viewBox="0 0 24 24"><path d="M14.5 8H17V4.5h-2.5C11.7 4.5 10 6.2 10 9v2H7v3.5h3V21h4v-6.5h3L17.5 11H14V9c0-.7.3-1 1-1Z"></path></svg></span><span class="footer__social" title="YouTube"><svg viewBox="0 0 24 24"><path d="M20.2 7.1c-.2-.9-.9-1.6-1.8-1.8C16.8 5 12 5 12 5s-4.8 0-6.4.3c-.9.2-1.6.9-1.8 1.8C3.5 8.7 3.5 12 3.5 12s0 3.3.3 4.9c.2.9.9 1.6 1.8 1.8 1.6.3 6.4.3 6.4.3s4.8 0 6.4-.3c.9-.2 1.6-.9 1.8-1.8.3-1.6.3-4.9.3-4.9s0-3.3-.3-4.9Z"></path><path class="footer__social-play" d="m10 15.5 5-3.5-5-3.5v7Z"></path></svg></span></div><span><a href="/privacy">Конфіденційність</a> · <a href="/terms">Умови</a></span></div></div></footer>`;
  }

  const FEATURE_LABELS = {
    pump: ["Помпа", { yes: "Є", no: "Без помпи" }], mineralizer: ["Мінералізація", { yes: "Є", no: "Без мінералізатора" }],
    flowType: ["Тип системи", { direct: "Прямоточна", tank: "З накопичувальним баком" }], stages: ["Ступені очищення", null],
    users: ["Кількість користувачів", null], capacity: ["Продуктивність", null], scope: ["Для об’єкта", { apartment: "Квартира", house: "Будинок", business: "Бізнес / HoReCa" }],
    waterSource: ["Джерело води", { mains: "Водогін", borehole: "Свердловина" }], installation: ["Встановлення", { "under-sink": "Під мийку" }],
    purpose: ["Призначення", { mechanical: "Механічне очищення", softening: "Пом’якшення", "iron-removal": "Знезалізнення", "chlorine-odor": "Хлор і запахи", complex: "Комплексне очищення" }]
  };
  function featureEntries(product, limit = 99) {
    return Object.entries(product.features || {}).map(([key, value]) => {
      const config = FEATURE_LABELS[key]; if (!config || !value) return null;
      const display = config[1]?.[value] || (key === "stages" ? `${value}` : key === "users" ? `${value} ос.` : value);
      return [config[0], display];
    }).filter(Boolean).slice(0, limit);
  }
  function detailEntries(product, limit = 99) {
    if (Array.isArray(product.technicalDetails) && product.technicalDetails.length) return product.technicalDetails.slice(0, limit);
    const features = featureEntries(product, limit);
    if (features.length) return features;
    return (product.attributes || []).map(attribute => [attribute.label, attribute.value]).filter(([label, value]) => label && value).slice(0, limit);
  }
  function waterCategoryUrl(slug) { return slug ? `/catalog/water-treatment/${encodeURIComponent(slug)}` : "/catalog/water-treatment"; }
  function waterCrumbs(product) {
    if (product.category !== "water") return `<nav class="page-breadcrumbs" aria-label="Хлібні крихти"><a href="/">Головна</a><span>→</span><a href="/catalog/heating">Опалення</a><span>→</span><a href="/brands/termojet">Termojet</a><span>→</span><span aria-current="page">${escapeHtml(product.primaryCategoryName)}</span></nav>`;
    const category = WATER.categoryBySlug[product.primaryCategory] || {};
    return `<nav class="page-breadcrumbs" aria-label="Хлібні крихти"><a href="/catalog/water-treatment">Каталог</a><span>→</span><a href="/catalog/water-supply">Водопостачання</a><span>→</span><a href="/catalog/water-treatment">Очищення води</a>${category.groupName ? `<span>→</span><a href="${waterCategoryUrl(product.primaryCategory)}">${escapeHtml(category.groupName)}</a>` : ""}<span>→</span><a aria-current="page" href="${waterCategoryUrl(product.primaryCategory)}">${escapeHtml(product.primaryCategoryName)}</a></nav>`;
  }
  function productCrumbs(product) {
    // Products from the database carry primaryCategoryId but no sectionId, so look the category up.
    const category = CATALOG?.categoryById?.[product.primaryCategoryId];
    if (CATALOG && (product.sectionId || category)) {
      const chain = category ? [...CATALOG.getCategoryAncestors(category.id), category] : [];
      return `<nav class="page-breadcrumbs" aria-label="Хлібні крихти"><a href="/">Головна</a><span>/</span><a href="/catalog">Каталог</a>${chain.map(item => `<span>/</span><a href="${CATALOG.getCategoryPath(item.id)}">${escapeHtml(item.title || item.name)}</a>`).join("")}<span>/</span><span aria-current="page">${escapeHtml(product.title)}</span></nav>`;
    }
    if (product.category === "water") return waterCrumbs(product);
    return `<nav class="page-breadcrumbs" aria-label="Хлібні крихти"><a href="/">Головна</a><span>/</span><a href="/catalog">Каталог</a><span>/</span><span aria-current="page">${escapeHtml(product.title || product.primaryCategoryName || "")}</span></nav>`;
  }

  function extendedProductCard(product) {
    return window.sofievkaCatalogUI?.renderProductCard(product, {
      favoriteIds: favorites(),
      compareIds: compareSelection(),
      cart: cart()
    }) || "";
  }

  function renderCatalogSystem() {
    return window.sofievkaCatalogUI?.render({ pageName: page }) || renderCatalogExtended();
  }

  function renderBrandSystem() {
    return window.sofievkaCatalogUI?.render({ pageName: "brand" }) || renderBrandExtended();
  }

  function renderCatalogExtended() {
    const PRODUCTS = WATER_PRODUCTS;
    const brands = [...new Set(WATER_PRODUCTS.map(product => product.brand))];
    const categoryTiles = WATER.taxonomy.map(group => ({ ...group, count: group.children.reduce((sum, item) => sum + (WATER.report.distribution[item.slug] || 0), 0) }));
    const skeletons = Array.from({ length: 6 }, () => `<div class="product-skeleton" aria-hidden="true"><i></i><b></b><span></span><span></span></div>`).join("");
    return `<section class="water-catalog-hero"><div class="container"><nav class="page-breadcrumbs" aria-label="Хлібні крихти"><a href="/catalog/water-treatment">Каталог</a><span>→</span><a href="/catalog/water-supply">Водопостачання</a><span>→</span><span aria-current="page">Очищення води</span></nav><p class="page-kicker">Очищення води</p><h1>Обладнання для очищення води</h1><p>Оберіть тип системи або задачу очищення. Бренд, ціна та підтверджені параметри допоможуть звузити вибір.</p></div></section><section class="page-section page-section--compact"><div class="container"><div class="water-category-grid">${categoryTiles.map(group => `<article><span>${String(group.count).padStart(2, "0")}</span><h2>${escapeHtml(group.name)}</h2><nav aria-label="${escapeHtml(group.name)}">${group.children.map(category => `<a href="${waterCategoryUrl(category.slug)}">${escapeHtml(category.name)} <small>${WATER.report.distribution[category.slug] || 0}</small></a>`).join("")}</nav></article>`).join("")}</div><a class="horeca-collection" href="/catalog/water-treatment?scope=business"><span>Добірка</span><strong>Рішення для бізнесу / HoReCa</strong><small>Товари залишаються у своїх основних категоріях</small></a></div></section><section class="page-section catalog-section"><div class="container"><div class="catalog-panel-head"><div><p class="page-kicker">Каталог товарів</p><h2 data-catalog-title>Усе обладнання</h2></div><button class="button button--secondary mobile-filter-button" type="button" data-filter-toggle aria-expanded="false">Фільтри</button></div><div class="active-filters" data-active-filters></div><div class="catalog-layout"><aside class="catalog-filter" data-filter aria-label="Фільтри каталогу"><div class="catalog-filter__head"><h2>Фільтри</h2><button type="button" data-filter-close aria-label="Закрити фільтри">Закрити</button></div><div class="filter-group"><strong>Бренд</strong>${brands.map(brand => `<label><input type="checkbox" value="${escapeHtml(brand.toLocaleLowerCase("en"))}" data-filter-key="brand"> ${escapeHtml(brand)}</label>`).join("")}</div><div class="filter-group"><strong>Ціна, грн</strong><div class="price-filter"><input type="number" min="0" inputmode="numeric" placeholder="від" aria-label="Мінімальна ціна" data-price-min><input type="number" min="0" inputmode="numeric" placeholder="до" aria-label="Максимальна ціна" data-price-max></div></div><div class="filter-group"><strong>Наявність</strong><label><input type="checkbox" value="in_stock" data-filter-key="availability"> В наявності</label></div><div class="filter-group"><strong>Для об’єкта</strong><label><input type="checkbox" value="apartment" data-filter-key="scope"> Квартира</label><label><input type="checkbox" value="house" data-filter-key="scope"> Будинок</label><label><input type="checkbox" value="business" data-filter-key="scope"> Бізнес / HoReCa</label></div><div class="filter-group"><strong>Джерело води</strong><label><input type="checkbox" value="mains" data-filter-key="waterSource"> Водогін</label><label><input type="checkbox" value="borehole" data-filter-key="waterSource"> Свердловина</label></div><div class="filter-group"><strong>Призначення очищення</strong><label><input type="checkbox" value="mechanical" data-filter-key="purpose"> Механічне</label><label><input type="checkbox" value="softening" data-filter-key="purpose"> Пом’якшення</label><label><input type="checkbox" value="iron-removal" data-filter-key="purpose"> Знезалізнення</label><label><input type="checkbox" value="chlorine-odor" data-filter-key="purpose"> Хлор і запахи</label><label><input type="checkbox" value="complex" data-filter-key="purpose"> Комплексне</label></div><div class="filter-group context-filter" data-context="reverse-osmosis"><strong>Зворотний осмос</strong><label><input type="checkbox" value="yes" data-filter-key="pump"> З помпою</label><label><input type="checkbox" value="yes" data-filter-key="mineralizer"> З мінералізатором</label><label><input type="checkbox" value="direct" data-filter-key="flowType"> Прямоточний</label><label><input type="checkbox" value="tank" data-filter-key="flowType"> З накопичувальним баком</label></div><button class="button button--secondary filter-clear-all" type="button" data-filter-clear>Очистити все</button></aside><div class="catalog-results"><div class="catalog-toolbar"><p>Знайдено: <strong data-result-count>${PRODUCTS.length}</strong></p><select data-catalog-sort aria-label="Сортування"><option value="popular">За замовчуванням</option><option value="price-asc">Спочатку дешевші</option><option value="price-desc">Спочатку дорожчі</option><option value="name">За назвою</option></select></div><div class="catalog-products is-loading" data-catalog-products>${skeletons}</div><div class="catalog-more"><button class="button button--secondary" type="button" data-load-more>Показати ще</button></div></div></div></div></section><section class="page-section water-help"><div class="container"><div><p class="page-kicker">Потрібна допомога</p><h2>Підберемо систему за аналізом води й умовами монтажу</h2><p>Для свердловини або комплексного очищення надішліть аналіз води, бажану витрату та фото місця встановлення.</p><a class="button button--primary" href="/contact">Отримати консультацію</a></div><div class="water-guide"><h3>Коротко про технології</h3><p><b>Механічне очищення</b> затримує пісок, мул та іржу. <b>Пом’якшення</b> знижує жорсткість. <b>Зворотний осмос</b> готує питну воду.</p><a href="/faq">Поширені запитання →</a></div></div></section>`;
  }

  function pdpIcon(label = "") {
    const value = label.toLocaleLowerCase("uk");
    let body = `<circle cx="12" cy="12" r="7"/><path d="M12 9v6M9 12h6"/>`;
    if (/продуктив|витрат|потік/.test(value)) body = `<path d="M4 12h14M14 7l5 5-5 5"/><path d="M5 7h4M5 17h4"/>`;
    else if (/мінерал|вода|очищ/.test(value)) body = `<path d="M12 3s6 6.2 6 11a6 6 0 1 1-12 0c0-4.8 6-11 6-11Z"/><path d="M9 15.5c.7 1.1 1.7 1.7 3 1.7"/>`;
    else if (/ступ|етап/.test(value)) body = `<path d="m5 8 7-4 7 4-7 4-7-4Z"/><path d="m5 12 7 4 7-4M5 16l7 4 7-4"/>`;
    else if (/помп|живлен|потуж/.test(value)) body = `<path d="m13 2-7 12h6l-1 8 7-12h-6l1-8Z"/>`;
    else if (/формат|розмір|габарит|фасув/.test(value)) body = `<path d="M4 7 12 3l8 4v10l-8 4-8-4V7Z"/><path d="m4 7 8 4 8-4M12 11v10"/>`;
    else if (/підключ|суміс/.test(value)) body = `<path d="M8.5 14.5 6 17a3.5 3.5 0 0 1-5-5l3-3a3.5 3.5 0 0 1 5 0M15.5 9.5 18 7a3.5 3.5 0 0 1 5 5l-3 3a3.5 3.5 0 0 1-5 0M8 16l8-8"/>`;
    else if (/ресурс|обслугов|комплект/.test(value)) body = `<path d="M20 7v5h-5M4 17v-5h5"/><path d="M18.2 15a7 7 0 0 1-11.7 2M5.8 9A7 7 0 0 1 17.5 7"/>`;
    else if (/температур/.test(value)) body = `<path d="M10 14.8V5a2 2 0 0 1 4 0v9.8a4 4 0 1 1-4 0Z"/><path d="M12 8v8"/>`;
    else if (/встанов|монтаж/.test(value)) body = `<path d="m14 5 5 5M12 7l5 5-9 9H3v-5l9-9Z"/><path d="m15 4 2-2 5 5-2 2"/>`;
    else if (/гарант|сертиф/.test(value)) body = `<path d="m12 3 7 3v5c0 4.7-2.7 8-7 10-4.3-2-7-5.3-7-10V6l7-3Z"/><path d="m9 12 2 2 4-5"/>`;
    return `<svg class="pdp-icon" viewBox="0 0 24 24" aria-hidden="true">${body}</svg>`;
  }

  // Source labels carry the unit after a comma («Тиск на вході, атм»). The short label drops it, so the unit
  // moves to a numeric value («3–6 атм») instead of disappearing.
  function factParts(label, value) {
    const text = String(label || "");
    const short = text.replace(/, .+$/, "");
    const shown = String(value ?? "");
    if (short === text) return [short, shown];
    const unit = text.slice(text.lastIndexOf(", ") + 2).trim();
    const unitLike = unit.length > 0 && unit.length <= 8 && !/[\d\s]/.test(unit);
    const hasUnit = shown.toLocaleLowerCase("uk-UA").endsWith(unit.toLocaleLowerCase("uk-UA"));
    return [short, unitLike && /\d/.test(shown) && !hasUnit ? `${shown} ${unit}` : shown];
  }

  // The specification table as a customer reads it. Imported sources repeat a characteristic under several names
  // (Grundfos: «Живлення», «Номінальна напруга», «U»), split one value over rows with the same label, use drawing
  // codes (B1, H2, W3 — meaningful only next to the drawing) and mix «2.37» with «2,21». Rows with the same label in
  // a group are merged, a value already shown under a synonym is dropped, drawing codes fold into one row.
  const SPEC_LABEL_NAMES = Object.freeze({ u: "Напруга", f: "Частота", "i max": "Струм, макс.", "i min": "Струм, мін.", g: "Різьба" });
  const SPEC_SERVICE_LABELS = /^(qt|pump head|найменування продукції|схема електричного підключення)$/i;
  const SPEC_DRAWING_CODE = /^(?:[ABCDHLW]\d{0,2}|DN\d)$/;
  const SPEC_SYNONYMS = Object.freeze([/^(вага|маса)/i, /(напруга|живлення)/i, /(^ip\b|ip-клас|клас захисту)/i, /(eei|енергоефективн)/i, /частот/i, /(потужн|теплопродуктивн)/i, /^(розмір )?(підключення|приєднання)/i]);
  const specValueKey = value => String(value).toLowerCase().replace(/(\d),(\d)/g, "$1.$2").replace(/\s+/g, "");
  const tidyUnits = text => String(text).replace(/\s+(″|")$/, "$1").replace(/м\s?3(?=\s?\/|\b|$)/g, "м³").replace(/м\s?2(?=\b|$)/g, "м²").replace(/\s+\/(?=год|хв|с(?![а-яіїєґa-z]))/g, "/");
  function tidySpecValue(label, value) {
    let text = tidyUnits(String(value ?? "").trim()).replace(/^(-?\d+)\.(\d+)(?=\s|$)/, "$1,$2");
    if (text === "0" && /^наявність/i.test(label)) text = "Немає";
    // A pipe thread («G 1 1/2») is not a length in millimetres.
    if (/^G\s?\d/.test(text)) text = text.replace(/\s*мм$/, "");
    return text;
  }

  function tidySpecificationGroups(groups) {
    const shownValues = [];
    const drawing = [];
    const tidy = groups.map(group => {
      const rows = new Map();
      group.items.forEach(([rawLabel, rawValue]) => {
        const source = String(rawLabel || "").trim();
        const mapped = SPEC_LABEL_NAMES[source.toLowerCase()];
        if (!source || SPEC_SERVICE_LABELS.test(source)) return;
        const label = mapped || tidyUnits(source);
        const value = tidySpecValue(label, rawValue);
        if (!value) return;
        if (!mapped && SPEC_DRAWING_CODE.test(source)) { drawing.push(`${source} ${value}`); return; }
        const key = label.toLocaleLowerCase("uk-UA").replace(/\s+/g, " ");
        const row = rows.get(key);
        if (row) { if (!row.values.includes(value)) row.values.push(value); return; }
        const family = SPEC_SYNONYMS.findIndex(pattern => pattern.test(label));
        const valueKey = specValueKey(value);
        if (family >= 0 && shownValues.some(entry => entry.family === family && entry.valueKey === valueKey)) return;
        if (family >= 0) shownValues.push({ family, valueKey });
        rows.set(key, { label, values: [value] });
      });
      return { ...group, rows: [...rows.values()] };
    });
    if (drawing.length) {
      const target = tidy.find(group => group.id === "dimensions") || tidy[tidy.length - 1];
      if (target) target.rows.push({ label: drawing.length > 1 ? "Розміри за кресленням" : "Розмір за кресленням", values: [drawing.join(" · ")] });
    }
    return tidy
      .map(({ rows, ...group }) => ({ ...group, items: rows.map(row => [row.label, row.values.join(" / ")]) }))
      .filter(group => group.items.length);
  }

  // A description paragraph that lists «name: value; name: value; …» repeats the table when most of its values are
  // already there («Характеристики моделі: …», «виробник підтверджує такі ключові дані: …», «За офіційною
  // специфікацією: …»); it is left out. Lists of series features keep their place: their values are not in the table.
  function withoutSpecificationLists(sections, groups) {
    const tableValues = new Set(groups.flatMap(group => group.items.map(([, value]) => specValueKey(value))));
    const tableText = [...tableValues].join(" ");
    const listItems = paragraph => {
      const body = String(paragraph).match(/^[^:]{3,140}:\s*([\s\S]+)$/)?.[1];
      const items = body ? body.split(/;\s*/).map(item => item.replace(/\.\s*$/, "").trim()).filter(Boolean) : [];
      return items.length >= 3 ? items : null;
    };
    const inTable = item => {
      const key = specValueKey(item.split(/\s[—–]\s|:\s/).pop() || item);
      return tableValues.has(key) || (key.length >= 4 && tableText.includes(key));
    };
    return sections
      .map(section => ({ ...section, paragraphs: section.paragraphs.filter(paragraph => {
        const items = listItems(paragraph);
        return !items || items.filter(inTable).length / items.length < 0.6;
      }) }))
      .filter(section => section.paragraphs.length);
  }

  // Warranty term when the manufacturer data names one («гарантія: 2 роки»), otherwise "".
  function warrantyTerm(product, groups) {
    const fromTable = groups.flatMap(group => group.items).find(([label]) => /гаранті/i.test(label))?.[1];
    const text = `${fromTable || ""} ${product.fullDescription || ""} ${JSON.stringify(product.descriptionSections || [])}`;
    const match = text.match(/гаранті[яїю]?[^.;\d]{0,24}?(\d{1,2})\s*(рок[иі]?|років|міс(?:яц[іяь]+)?)/i) || text.match(/(\d{1,2})\s*(рок[иі]?|років|міс(?:яц[іяь]+)?)\s*гаранті/i);
    if (!match) return "";
    const number = Number(match[1]);
    if (/^міс/i.test(match[2])) return `${number} міс.`;
    return `${number} ${number === 1 ? "рік" : number < 5 ? "роки" : "років"}`;
  }

  // Parts, consumables and fittings are not installed by a service visit; the trust strip and the warranty line
  // describe them differently from equipment.
  const PART_PATTERN = /(комплектуюч|аксесуар|картридж|завантаж|фільтрувальн|смол[аи]|сіль|фітинг|коліно|муфт|трійник|димох|запчаст|шланг|кабель|ущільн|фланц|кріплен|форсунк|магістраль|ремкомплект|датчик|антен|подовжен|спіраль|колосник|двер|вентилятор)/i;
  function isPartOrConsumable(product) {
    const type = String(product.normalizedAttributes?.productType || product.type || "");
    const category = CATALOG?.categoryById?.[product.primaryCategoryId]?.name || "";
    const titleStart = /^(аксесуар|комплект(?: змінних)? картридж|картридж|коліно|муфт|трійник|фланц|ущільн|шланг|кріплен|запчаст|ремкомплект|подовжен|антен|спіраль|колосник|двер|димох|коаксіальн|роздільн)/i;
    return PART_PATTERN.test(`${type} ${category}`) || titleStart.test(String(product.title || "").trim()) || !(window.sofievkaPdp?.installationRelevant?.(product) ?? true);
  }

  // «20 кВт FOCUS (5-25 кВт) з пневмоочищенням теплообмінника», «твердопаливний Feniks Серія B new 10 кВт»: a piece of
  // the product name stored as the model (the source's «Модель» field), not a manufacturer designation.
  const descriptiveModel = model => /[а-яіїєґ]{3,}[^а-яіїєґ]+[а-яіїєґ]{3,}/i.test(String(model).replace(/(^|[^а-яіїєґa-z])(квт|вт|кабель|кабелем)(?![а-яіїєґa-z])/gi, "$1"));

  // A long descriptive series («Аксесуари регулювання температури для традиційних котлів») that the title already
  // contains (without the brand) adds a second copy of the heading.
  function seriesRepeatsTitle(series, product) {
    const brand = String(window.sofievkaPdp?.brand?.(product)?.name || product.brand || "").toLocaleLowerCase("uk-UA");
    const normalize = text => {
      const lower = String(text).toLocaleLowerCase("uk-UA");
      return (brand ? lower.split(brand).join(" ") : lower).replace(/\s+/g, " ").trim();
    };
    const name = normalize(series);
    return name.split(" ").length >= 3 && normalize(product.title).includes(name);
  }

  // EAN/GTIN from the manufacturer data (Grundfos lists «EAN номер»): 8, 12, 13 or 14 digits.
  function productGtin(product) {
    const rows = [...(product.unmappedAttributes || []), ...(product.sourceAttributes || [])];
    const value = product.ean || product.gtin || rows.find(item => /^(ean|gtin|штрих)/i.test(String(item?.label || "").trim()))?.value;
    const digits = String(value || "").replace(/\D/g, "");
    return [8, 12, 13, 14].includes(digits.length) ? digits : "";
  }

  // Search results show about 60 characters of a title: the generic tail goes first, the shop name stays.
  function shortSeoTitle(title) {
    let text = String(title || "").replace(/\s+/g, " ").trim();
    if (text.length > 65) text = text.replace(/\s+—\s+характеристики(?: та ціна)?(?=\s*\|)/i, "");
    return text;
  }

  function selectKeyFacts(product) {
    return (window.sofievkaPdp?.keySpecs(product, 5) || []).map(item => [item.label, item.value]);
  }

  function galleryImages(product) {
    return window.sofievkaPdp?.images(product) || [];
  }

  function groupTechnicalDetails(product) {
    return (window.sofievkaPdp?.specificationGroups(product) || []).map(group => ({ ...group, icon: group.id === "performance" ? "Продуктивність" : group.id === "connection" ? "Підключення" : group.id === "dimensions" ? "Габарити" : "Технічні дані", items: group.items.map(item => [item.label, item.value]) }));
  }

  function customerDescriptionSections(product) {
    if (Array.isArray(product.descriptionSections) && product.descriptionSections.length) return product.descriptionSections;
    if (product.source?.supplier !== "ecosoft") {
      const text = String(product.fullDescription || product.description || "").trim();
      return text ? [{ title: "Про товар", paragraphs: [text] }] : [];
    }
    const title = product.title;
    const category = product.primaryCategoryId;
    const extraBenefits = [
      /помп|pump/i.test(title) ? "Вбудована помпа допомагає системі стабільно працювати там, де тиску у водопроводі недостатньо для мембрани." : "",
      /мінерал|aqua ?calcium|calcium/i.test(title) ? "Фінішний модуль коригує мінеральний склад і смак уже очищеної води." : "",
      /wifi|connect/i.test(title) ? "Підключені функції спрощують контроль стану системи та своєчасне обслуговування." : ""
    ].filter(Boolean);

    let intro;
    let benefits;
    let principle;
    let selection;
    if (category === "reverse-osmosis") {
      intro = `${title} — система глибокого очищення питної води для дому або професійного використання. Вона зменшує вміст розчинених домішок, солей жорсткості та інших забруднень, які проходять крізь звичайні механічні картриджі.`;
      benefits = `Головна перевага зворотного осмосу — стабільна якість води для пиття, приготування їжі та напоїв. Система працює без постійної участі користувача: достатньо вчасно обслуговувати змінні елементи.${extraBenefits.length ? ` ${extraBenefits.join(" ")}` : ""}`;
      principle = "Вода послідовно проходить попереднє очищення, а потім надходить на напівпроникну мембрану. Мембрана пропускає молекули води, тоді як основна частина розчинених домішок відводиться в дренаж; після цього вода проходить фінішне кондиціювання.";
      selection = `Перед замовленням потрібно звірити тиск і температуру вхідної води, потрібну продуктивність та місце для монтажу.`;
    } else if (category === "flow-filters") {
      intro = `${title} — проточна система для доочищення водопровідної води без накопичувального бака. Очищена вода готується під час користування та подається до окремого питного крана.`;
      benefits = "Такий формат займає небагато місця під мийкою, не потребує підключення до дренажу та зберігає природний мінеральний склад води. Система зручна там, де вихідна вода вже відповідає базовим вимогам, але потребує покращення смаку, запаху й прозорості.";
      principle = "Картриджі працюють послідовно: механічний ступінь затримує завислі частинки, а сорбційні матеріали зменшують вміст хлору й органічних домішок. Кожен наступний етап доповнює попередній.";
      selection = `Ресурс залежить від якості води та фактичного споживання, тому елементи слід замінювати комплектом за рекомендованим інтервалом.`;
    } else if (category === "mechanical-treatment") {
      intro = `${title} — система попереднього очищення води для будинку або комерційного об’єкта. Її завдання — затримувати пісок, мул, іржу та інші завислі частинки до того, як вода потрапить у сантехніку й наступні ступені водопідготовки.`;
      benefits = "Попереднє очищення захищає трубопровід, арматуру, побутову техніку та більш чутливі фільтри від передчасного забруднення. Автоматизована робота зменшує кількість ручного обслуговування.";
      principle = "Потік проходить крізь фільтрувальне завантаження, де механічні домішки утримуються в товщі матеріалу. Під час промивання накопичені забруднення вимиваються в каналізацію, а завантаження відновлює робочу здатність.";
      selection = `Модель підбирають за піковою витратою води, розміром підключення, робочим тиском і результатом аналізу води.`;
    } else if (category === "water-softening") {
      intro = `${title} — система пом’якшення води, яка зменшує концентрацію солей жорсткості. Вона допомагає запобігати накипу на нагрівальних елементах, сантехніці та теплообмінниках.`;
      benefits = "Пом’якшена вода знижує утворення білого нальоту, покращує роботу мийних засобів і допомагає продовжити строк служби обладнання. Автоматичний клапан керує робочими циклами та регенерацією.";
      principle = "Вода проходить крізь іонообмінну смолу, яка затримує іони кальцію та магнію. Коли ресурс смоли вичерпується, система відновлює її розчином солі та повертається до фільтрації.";
      selection = `Для коректного підбору потрібні аналіз води, пікова витрата, добове споживання й дані про каналізацію та місце монтажу.`;
    } else if (category === "complex-treatment") {
      intro = `${title} — система комплексного очищення води для об’єктів, де одночасно присутні кілька типових проблем: жорсткість, залізо, марганець або органічні домішки. Конкретний склад забруднень обов’язково підтверджують аналізом води.`;
      benefits = "Одна установка може замінити кілька послідовних ступенів очищення, заощаджуючи місце та спрощуючи обслуговування. Керування робочими циклами й відновленням завантаження відбувається автоматично.";
      principle = "Спеціалізоване багатокомпонентне завантаження поєднує кілька механізмів очищення. Після вичерпання робочої ємності система проводить регенерацію та вимиває накопичені домішки в каналізацію.";
      selection = `Ефективність залежить від складу вихідної води, витрати й умов експлуатації, тому модель підбирають тільки після аналізу води.`;
    } else if (category === "chlorine-odor-removal") {
      intro = `${title} — система сорбційного очищення води від хлору, органічних сполук та небажаних запахів. Її встановлюють на вводі води, щоб покращити її органолептичні властивості в усіх точках споживання.`;
      benefits = "Очищення робить воду комфортнішою для побутового використання та допомагає захистити наступні ступені водопідготовки від окиснювального впливу хлору. Автоматична промивка підтримує роботу завантаження.";
      principle = "Вода контактує із сорбційним матеріалом, на поверхні якого утримуються хлор та частина органічних домішок. Під час зворотного промивання шар розпушується й очищується від накопичених механічних частинок.";
      selection = `Підбір виконують за піковою витратою, вмістом хлору й органіки, робочим тиском та доступною витратою води на промивання.`;
    } else if (category === "mainline-filters-housings") {
      if (/наповнювач|засипк/i.test(title)) {
        intro = `${title} — змінний матеріал для сервісного обслуговування фільтра від накипу. Він дає змогу відновити роботу наявного корпуса без заміни всього пристрою.`;
        benefits = "Регулярне оновлення наповнювача допомагає захищати нагрівальні елементи побутової техніки від твердих відкладень і підтримувати нормальний протік води через фільтр.";
        principle = "Під час контакту з водою активний компонент впливає на утворення кристалів солей жорсткості, щоб вони менше закріплювалися на нагрітих поверхнях. Це захисна підготовка технічної води, а не пом’якшення для пиття.";
        selection = `Перед заміною потрібно звірити сумісність із корпусом, об’єм засипки та рекомендований ресурс.`;
      } else if (/картридж/i.test(title)) {
        intro = `${title} — змінний елемент для обслуговування магістрального фільтра. Він відновлює захист обладнання від накипу без заміни корпуса та підключення.`;
        benefits = "Своєчасна заміна картриджа допомагає підтримувати стабільний потік і зменшує утворення твердих відкладень на нагрівальних елементах.";
        principle = "Вода проходить крізь активний матеріал картриджа, який впливає на кристалізацію солей жорсткості. Такий елемент призначений для технічного захисту обладнання, а не для приготування питної води.";
        selection = `Потрібно перевірити сумісність із корпусом, температуру води та рекомендований строк служби.`;
      } else if (/накип/i.test(title)) {
        intro = `${title} — компактний проточний фільтр для захисту пральної, посудомийної або іншої водонагрівальної техніки від накипу.`;
        benefits = "Фільтр установлюється безпосередньо на лінії подачі води до приладу, займає мало місця та обслуговується заміною наповнювача або картриджа.";
        principle = "Під час проходження води активний матеріал зменшує здатність солей жорсткості формувати щільні відкладення на нагрітих поверхнях. Це продовжує робочий період техніки між очищеннями.";
        selection = `Перед монтажем звіряють різьбу підключення, температуру води, напрям потоку та ресурс елемента.`;
      } else {
        intro = `${title} — магістральний фільтр або корпус для очищення води на вході до квартири, будинку чи окремого обладнання. Призначення залежить від установленого фільтрувального елемента.`;
        benefits = "Магістральний формат дає змогу захистити одразу кілька точок водорозбору, а змінний картридж можна підібрати під конкретне завдання — від механічних домішок до покращення запаху води.";
        principle = "Весь потік проходить через змінний елемент усередині герметичного корпусу. Забруднення затримуються матеріалом картриджа, тому його ресурс і своєчасна заміна прямо впливають на перепад тиску та якість очищення.";
        selection = `Потрібно перевірити типорозмір картриджа, діаметр приєднання, температуру води та допустимий робочий тиск.`;
      }
    } else if (category === "drinking-system-cartridges") {
      intro = `${title} — змінний елемент або комплект картриджів для обслуговування питної системи. Він відновлює передбачену виробником послідовність очищення без заміни самого фільтра.`;
      benefits = "Своєчасна заміна підтримує смак і прозорість води, захищає наступні ступені та не допускає надмірного падіння продуктивності. Комплект зручний тим, що сумісні елементи змінюються одночасно.";
      principle = "Залежно від складу комплекту вода проходить механічну, сорбційну або фінішну обробку. Кожен картридж виконує окреме завдання, а загальний результат залежить від правильної послідовності встановлення.";
      selection = `Перед купівлею слід звірити сумісність із моделлю фільтра та рекомендований інтервал заміни.`;
    } else if (category === "mainline-cartridges") {
      intro = `${title} — змінний картридж для магістрального корпусу. Він виконує конкретне завдання очищення та дає змогу обслуговувати систему без заміни корпуса.`;
      benefits = "Правильно підібраний елемент захищає сантехніку й побутову техніку, допомагає підтримувати потрібну якість води та передбачувану пропускну здатність системи.";
      principle = "Вода проходить крізь фільтрувальний матеріал по всій робочій площі картриджа. Частинки або розчинені домішки затримуються відповідно до типу матеріалу, а після вичерпання ресурсу елемент замінюють.";
      selection = `Ключові критерії — типорозмір, матеріал, тонкість фільтрації, температура води та сумісність із корпусом.`;
    } else if (category === "filter-media") {
      if (/сіл|salt|ecosil/i.test(title)) {
        intro = `${title} — витратний матеріал для регенерації іонообмінної смоли в системах пом’якшення води. Таблетована форма рівномірно розчиняється та підходить для приготування сольового розчину в баку системи.`;
        benefits = "Чиста таблетована сіль допомагає смолі повноцінно відновлювати робочу ємність і зменшує ризик осаду в сольовому баку. Регулярне поповнення запасу потрібне для безперервного пом’якшення води.";
        principle = "Під час регенерації система забирає сольовий розчин і пропускає його крізь смолу. Іони натрію витісняють накопичені кальцій і магній, після чого домішки вимиваються в каналізацію.";
        selection = `Сіль засипають у передбачений для неї бак і підтримують рівень відповідно до інструкції фільтра. Витрата залежить від жорсткості води, об’єму смоли та частоти регенерацій.`;
      } else if (/кварц|пісок|sand/i.test(title)) {
        intro = `${title} — інертний матеріал для формування підтримувального шару у завантажувальному фільтрі. Він використовується як підкладка під основне робоче завантаження.`;
        benefits = "Правильно сформований шар допомагає рівномірно розподіляти потік, утримує дрібніше завантаження та захищає нижню дренажно-розподільчу систему корпуса.";
        principle = "Вода проходить між зернами матеріалу, а стабільна гранулометрія підтримує структуру шару під час фільтрації та зворотного промивання. Сам матеріал не замінює активне очищувальне завантаження.";
        selection = `Фракцію й кількість визначають за діаметром корпуса, конструкцією дренажу та схемою завантаження. Перед засипанням матеріал слід використовувати згідно з проєктом системи.`;
      } else {
        intro = `${title} — фільтрувальний матеріал для завантажувальних систем водопідготовки. Його використовують для первинного запуску установки або планової заміни робочого середовища.`;
        benefits = "Окреме завантаження дає змогу відновити ресурс системи та зберегти її корпус, автоматику й підключення. Результат залежить від відповідності матеріалу складу води та режиму роботи фільтра.";
        principle = "Під час проходження води матеріал затримує або перетворює цільові домішки завдяки своїм сорбційним, каталітичним чи іонообмінним властивостям. Конкретний механізм залежить від типу завантаження.";
        selection = `Матеріал і його кількість підбирають за аналізом води, об’ємом корпуса та параметрами керувального клапана. Змішувати різні завантаження без проєктного розрахунку не слід.`;
      }
    } else {
      const text = String(product.fullDescription || product.description || "").trim();
      return text ? [{ title: "Про товар", paragraphs: [text] }] : [];
    }
    return [
      { title: "Що це за система", paragraphs: [intro] },
      { title: "Переваги у щоденному використанні", paragraphs: [benefits] },
      { title: "Як працює", paragraphs: [principle] },
      { title: "Підбір та обслуговування", paragraphs: [selection] }
    ];
  }

  function emphasizeDescriptionParagraph(paragraph, sectionTitle, product) {
    const escaped = escapeHtml(paragraph);
    const escapedTitle = escapeHtml(product.title);
    if (sectionTitle === "Що це за система" && escaped.includes(escapedTitle)) {
      return escaped.replace(escapedTitle, `<strong>${escapedTitle}</strong>`);
    }
    const firstSentence = escaped.match(/^(.+?[.!?])(?:\s|$)/)?.[1];
    if (firstSentence && firstSentence.length <= 240) return `<strong>${firstSentence}</strong>${escaped.slice(firstSentence.length)}`;
    return escaped;
  }

  const pdpPlainText = value => String(value || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\r\n?/g, "\n")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  function pdpExcerpt(value, limit = 220) {
    const text = pdpPlainText(value);
    if (text.length <= limit) return text;
    const clipped = text.slice(0, limit + 1).replace(/\s+\S*$/, "").trim();
    return `${clipped || text.slice(0, limit).trim()}…`;
  }

  function createPdpViewModel(product) {
    const groups = tidySpecificationGroups((window.sofievkaPdp?.specificationGroups?.(product) || []).map(group => ({ ...group, items: group.items.map(item => [item.label, item.value]) })));
    const descriptionSections = withoutSpecificationLists(customerDescriptionSections(product)
      .map(section => ({
        title: pdpPlainText(section.title),
        paragraphs: (section.paragraphs || []).map(pdpPlainText).filter(Boolean)
      }))
      .filter(section => section.paragraphs.length), groups);
    const fallbackDescription = pdpPlainText(product.fullDescription || product.description || "");
    const description = descriptionSections.flatMap(section => section.paragraphs).join("\n\n") || fallbackDescription;
    const summarySource = pdpPlainText(product.shortDescription || product.description || "");
    const purchase = window.sofievkaPdp?.purchase?.(product) || {
      status: product.availability || "unknown",
      statusLabel: product.availabilityLabel || "Наявність уточнюйте",
      amount: Number(product.price) || null,
      oldAmount: null,
      purchasable: !["out_of_stock", "discontinued"].includes(product.availability) && Number(product.price) > 0
    };
    const compatibilityValue = product.normalizedAttributes?.compatibility;
    return Object.freeze({
      product,
      images: galleryImages(product),
      keyFacts: (window.sofievkaPdp?.keySpecs?.(product, 6) || []).map(item => [item.label, item.value]),
      groups,
      warranty: warrantyTerm(product, groups),
      partOrConsumable: isPartOrConsumable(product),
      documents: window.sofievkaPdp?.documents?.(product) || [],
      accessories: window.sofievkaPdp?.accessoryProducts?.(product, 8) || [],
      compatibleProducts: window.sofievkaPdp?.compatibleProducts?.(product, 8) || [],
      similarProducts: window.sofievkaPdp?.relatedProducts?.(product, PDP_RAIL_LIMIT) || [],
      purchase,
      model: window.sofievkaPdp?.model?.(product) || product.sku,
      series: CATALOG?.attributeSchema?.seriesLabels?.[product.seriesId] || "",
      description,
      descriptionSections,
      summary: summarySource && summarySource !== description ? pdpExcerpt(summarySource) : "",
      compatibility: compatibilityValue ? CATALOG.valueLabel(CATALOG.attributeDefinitions.compatibility, compatibilityValue) : "",
      installationRelevant: window.sofievkaPdp?.installationRelevant?.(product) ?? true,
      cartQuantity: Number(cart()[product.id] || 0),
      favoriteActive: favorites().includes(product.id),
      compareActive: compareSelection().includes(product.id)
    });
  }

  function renderPdpPrice(view) {
    const { purchase, product } = view;
    return purchase.amount
      ? `<div class="pdp-price">${purchase.oldAmount ? `<del>${salesUnits.price(purchase.oldAmount, product, money)}</del>` : ""}<strong>${salesUnits.price(purchase.amount, product, money)}</strong></div>`
      : `<strong class="pdp-price pdp-price--request">Ціну уточнюйте</strong>`;
  }

  function renderPdpPrimaryAction(view, modifier = "") {
    const { product, purchase, cartQuantity } = view;
    if (purchase.purchasable) {
      const label = cartQuantity ? `У кошику · ${salesUnits.quantityLabel(cartQuantity, product)}` : "Купити";
      return `<button class="button button--primary pdp-buy${modifier ? ` ${modifier}` : ""}${cartQuantity ? " is-in-cart" : ""}" type="button" data-add="${escapeHtml(product.id)}" aria-label="${escapeHtml(cartQuantity ? `У кошику ${salesUnits.quantityLabel(cartQuantity, product)} Додати ще` : `Додати ${product.title} до кошика`)}">${pdpIcon("Кошик")}<span data-buy-label>${label}</span></button>`;
    }
    // Same wording as the catalogue cards (catalog-ui.js productCard).
    const label = purchase.amount ? "Уточнити наявність" : "Запитати ціну";
    return `<a class="button button--primary pdp-buy pdp-buy--consult${modifier ? ` ${modifier}` : ""}" href="/contact?product=${encodeURIComponent(product.id)}#contact-form">${pdpIcon("Консультація")}<span>${label}</span></a>`;
  }

  function renderPdpIdentity(view) {
    const { product, model, series, summary, keyFacts, groups } = view;
    const topFacts = keyFacts.slice(0, 4);
    // Placeholder SKUs from the import are not shown (AUD-034); the model is shown when it is a real one.
    const sku = displaySku(product);
    const shownModel = model && model !== product.sku && model !== product.id && displaySku({ ...product, sku: model }) && !descriptiveModel(model) ? model : "";
    const identifiers = `${shownModel && shownModel !== sku ? `<div><dt>Модель</dt><dd>${escapeHtml(shownModel)}</dd></div>` : ""}${sku ? `<div><dt>Артикул</dt><dd>${escapeHtml(sku)}<button class="pdp-copy-code" type="button" data-copy-sku="${escapeHtml(sku)}" aria-label="Копіювати артикул ${escapeHtml(sku)}">${pdpIcon("Документ")}</button></dd></div>` : ""}`;
    const lead = topFacts.length
      ? `<dl class="pdp-top-facts">${topFacts.map(fact => factParts(...fact)).map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join("")}${groups.length ? `<a href="#specifications" data-pdp-jump="specifications">Усі характеристики →</a>` : ""}</dl>`
      : summary ? `<p class="pdp-summary">${escapeHtml(summary)}</p>` : "";
    return `<header class="pdp-heading">
      ${series && !seriesRepeatsTitle(series, product) ? `<div class="pdp-heading__top"><span class="pdp__series">Серія ${escapeHtml(series)}</span></div>` : ""}
      <h1>${escapeHtml(product.title)}</h1>
      ${identifiers ? `<dl class="pdp-identifiers">${identifiers}</dl>` : ""}
    </header>${lead}`;
  }

  function renderPdpGallery(view) {
    const { product, images } = view;
    const mainImage = images[0] || "";
    const thumbs = images.length > 1 ? `<div class="pdp-thumbs" aria-label="Галерея товару">${images.map((src, index) => `<button class="pdp-thumb${index === 0 ? " is-active" : ""}" type="button" data-gallery-thumb data-gallery-index="${index}" data-gallery-src="${escapeHtml(src)}" data-gallery-alt="${escapeHtml(product.title)}${index ? `, фото ${index + 1}` : ""}" aria-label="Показати фото ${index + 1}" aria-pressed="${index === 0}"><img src="${escapeHtml(src)}" width="144" height="108" loading="${index ? "lazy" : "eager"}" alt=""></button>`).join("")}</div>` : "";
    return `<div class="pdp-gallery${images.length > 1 ? "" : " pdp-gallery--single"}" data-product-gallery tabindex="-1">
      ${thumbs}
      <div class="pdp__media${mainImage ? "" : " is-fallback"}" data-gallery-main>
        ${mainImage ? `<img data-gallery-main-image src="${escapeHtml(mainImage)}" width="1000" height="1000" fetchpriority="high" decoding="async" onerror="this.hidden=true;this.parentElement.classList.add('is-fallback')" alt="${escapeHtml(product.title)}">` : ""}
        ${mainImage ? `<button class="pdp-gallery__image-hit" type="button" data-gallery-open aria-label="Відкрити фото товару у повному розмірі"></button>` : ""}
        <span class="pdp-image-fallback" aria-hidden="true">${pdpIcon("Габарити")}<b>Фото готується</b></span>
        ${images.length > 1 ? `<span class="pdp-gallery__counter" data-gallery-counter>1 / ${images.length}</span><button class="pdp-gallery__arrow pdp-gallery__arrow--prev" type="button" data-gallery-prev aria-label="Попереднє фото">←</button><button class="pdp-gallery__arrow pdp-gallery__arrow--next" type="button" data-gallery-next aria-label="Наступне фото">→</button>` : ""}
        ${mainImage ? `<button class="pdp-gallery__zoom" type="button" data-gallery-zoom aria-label="Відкрити збільшене фото">${pdpIcon("Збільшити")}<span>Збільшити</span></button>` : ""}
      </div>
    </div>`;
  }

  function renderPdpPurchase(view) {
    const { product, purchase, favoriteActive, compareActive } = view;
    const phone = window.sofievkaSiteSettings?.current?.stores?.[0]?.phones?.[0] || "+38 (050) 358-22-84";
    const phoneLink = `tel:+${phone.replace(/\D/g, "")}`;
    const quantity = purchase.purchasable ? `<div class="pdp-quantity" aria-label="Кількість, ${salesUnits.label(product)}"><button type="button" data-pdp-qty-change="-1" aria-label="Зменшити кількість">−</button><input type="number" min="1" max="${CART_MAX_QUANTITY}" step="1" value="1" inputmode="numeric" data-product-qty aria-label="Кількість, ${salesUnits.label(product)}"><button type="button" data-pdp-qty-change="1" aria-label="Збільшити кількість">+</button></div><span class="pdp-unit">${salesUnits.label(product)}</span>` : "";
    return `<div class="pdp-purchase" data-pdp-purchase>
      <div class="pdp-purchase__line"><span class="buy-box__status buy-box__status--${escapeHtml(purchase.status)}"><i aria-hidden="true"></i>${escapeHtml(purchase.statusLabel)}</span>${renderPdpPrice(view)}</div>
      <div class="pdp-buy-row${purchase.purchasable ? "" : " pdp-buy-row--single"}">${quantity}${renderPdpPrimaryAction(view)}<p class="pdp-call">Потрібна порада? <a href="${escapeHtml(phoneLink)}" data-site-primary-phone>${escapeHtml(phone)}</a></p></div>
      <div class="pdp-secondary-actions"><button class="pdp-favorite${favoriteActive ? " is-active" : ""}" type="button" data-favorite="${escapeHtml(product.id)}" aria-label="${favoriteActive ? "Видалити з обраного" : "Додати в обране"}" aria-pressed="${favoriteActive}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78Z"/></svg><span>${favoriteActive ? "В обраному" : "В обране"}</span></button><button class="pdp-compare${compareActive ? " is-active" : ""}" type="button" data-compare="${escapeHtml(product.id)}" aria-label="${compareActive ? "Видалити з порівняння" : "Додати до порівняння"}" aria-pressed="${compareActive}">${pdpIcon("Порівняти")}<span>${compareActive ? "У порівнянні" : "Порівняти"}</span></button></div>
      <p class="pdp-service-note">Ціну, наявність і комплектність менеджер підтвердить перед оплатою. <a href="/contact?product=${encodeURIComponent(product.id)}&amp;intent=match#contact-form">Підібрати аналог або комплектуючі</a></p>
    </div>`;
  }

  // Equipment: warranty (the manufacturer's term when the data names one) and installation; parts, consumables
  // and fittings: the return terms instead, no installation line.
  function renderPdpTrust(view) {
    const { product, installationRelevant, partOrConsumable, warranty } = view;
    const items = [
      ["/assets/icons/icon-delivery.svg", "Доставка", "по Україні, самовивіз безкоштовно", "/delivery"],
      partOrConsumable
        ? ["/assets/icons/icon-warranty.svg", "Обмін і повернення", "14 днів, якщо товар не встановлювали", "/returns"]
        : ["/assets/icons/icon-warranty.svg", "Гарантія", product.warranty || (warranty ? `${warranty} від виробника` : "від виробника"), "/warranty"],
      ...(installationRelevant && !partOrConsumable ? [["/assets/icons/icon-installation.svg", "Монтаж і сервіс", "підбір, монтаж і запуск", "/installation"]] : [])
    ];
    return `<ul class="pdp-trust" id="purchase-info" aria-label="Доставка, гарантія та сервіс">${items.map(([icon, title, text, href]) => `<li><a href="${href}"><img src="${icon}" width="24" height="24" alt=""><span><strong>${escapeHtml(title)}</strong><small>${escapeHtml(text)}</small></span></a></li>`).join("")}</ul>`;
  }

  function renderPdpKeySpecifications(view) {
    if (!view.keyFacts.length) return "";
    return `<aside class="pdp-key-specs" aria-labelledby="key-specs-title"><h3 id="key-specs-title">Ключові характеристики</h3><dl>${view.keyFacts.map(fact => factParts(...fact)).map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join("")}</dl></aside>`;
  }

  // The key facts are already at the top of the page and in the table; the description stands on its own here.
  function renderPdpOverview(view) {
    if (!view.description) return "";
    const generic = /^(опис|про товар)$/i;
    const structuredDescription = view.descriptionSections.length
      ? view.descriptionSections.map((section, index) => `<section>${section.title && !(index === 0 && generic.test(section.title)) ? `<h3>${escapeHtml(section.title)}</h3>` : ""}${section.paragraphs.map(paragraph => `<p>${escapeHtml(paragraph)}</p>`).join("")}</section>`).join("")
      : view.description.split(/\n{2,}/).filter(Boolean).map(paragraph => `<p>${escapeHtml(paragraph)}</p>`).join("");
    return `<section class="pdp-detail-section pdp-overview" id="overview" aria-labelledby="overview-title"><div class="container"><details class="pdp-module" data-pdp-module open><summary><span>Опис</span><b aria-hidden="true"></b></summary><div class="pdp-module__body"><div class="pdp-section__head"><h2 id="overview-title">Опис</h2></div><div class="pdp-overview__grid is-single"><div class="pdp-description-copy">${structuredDescription}</div></div></div></details></div></section>`;
  }

  // Groups from the PDP engine (main, performance, connection, dimensions, other, full source list) get their own
  // headings; a single group is shown as one table without a heading.
  function renderPdpSpecifications(view) {
    if (!view.groups.length) return "";
    const table = items => `<dl class="pdp-spec-table">${items.map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join("")}</dl>`;
    const rows = view.groups.reduce((total, group) => total + group.items.length, 0);
    const body = view.groups.length > 1 && rows > 12
      ? view.groups.map(group => `<section class="pdp-spec-group"><h3>${escapeHtml(group.id === "complete" ? "Додаткові характеристики" : group.title)}</h3>${table(group.items)}</section>`).join("")
      : table(view.groups.flatMap(group => group.items));
    return `<section class="pdp-detail-section pdp-specifications" id="specifications" aria-labelledby="specifications-title"><div class="container"><details class="pdp-module" data-pdp-module open><summary><span>Характеристики</span><b aria-hidden="true"></b></summary><div class="pdp-module__body"><div class="pdp-section__head"><h2 id="specifications-title">Характеристики</h2></div>${body}</div></details></div></section>`;
  }

  function renderPdpCompatibility(view) {
    if (!view.compatibility) return "";
    return `<section class="pdp-detail-section pdp-compatibility" id="compatibility" aria-labelledby="compatibility-title"><div class="container"><details class="pdp-module" data-pdp-module open><summary><span>Сумісність</span><b aria-hidden="true"></b></summary><div class="pdp-module__body"><div class="pdp-compatibility__row"><div>${pdpIcon("Сумісність")}<h2 id="compatibility-title">Сумісність</h2></div><p>${escapeHtml(view.compatibility)}</p><a href="/contact?product=${encodeURIComponent(view.product.id)}#contact-form">Перевірити для вашої системи →</a></div></div></details></div></section>`;
  }

  function renderPdpDocuments(view) {
    if (!view.documents.length) return "";
    return `<section class="pdp-detail-section pdp-documents" id="documents" aria-labelledby="documents-title"><div class="container"><details class="pdp-module" data-pdp-module open><summary><span>Документи</span><b aria-hidden="true"></b></summary><div class="pdp-module__body"><div class="pdp-section__head"><h2 id="documents-title">Документи</h2></div><div class="pdp-document-list">${view.documents.map(doc => `<a href="${escapeHtml(doc.url)}" target="_blank" rel="noreferrer"><span class="pdp-document-list__icon">${pdpIcon("Документ")}</span><span><small>${escapeHtml([doc.type, doc.language, doc.audience, doc.size].filter(Boolean).join(" · "))}</small><strong>${escapeHtml(doc.title)}</strong></span><b>Відкрити ↗</b></a>`).join("")}</div></div></details></div></section>`;
  }

  // Products this browser opened before (localStorage «sofievka-viewed», newest first), without the current one
  // and without those the rails above already show.
  function recentlyViewedProducts(product, view) {
    let ids = [];
    try { ids = JSON.parse(localStorage.getItem("sofievka-viewed")) || []; } catch {}
    const shown = new Set([product.id, ...[view.compatibleProducts, view.accessories, view.similarProducts].flat().filter(Boolean).map(item => item.id)]);
    return [...new Set(Array.isArray(ids) ? ids : [])].filter(id => !shown.has(id)).map(productById).filter(Boolean).slice(0, PDP_RAIL_LIMIT);
  }

  function renderPdpProductRail({ id, title, products }) {
    if (!products.length) return "";
    const cards = products.map(product => window.sofievkaCatalogUI?.renderProductCard(product, {
      variant: "compact", favoriteIds: favorites(), compareIds: compareSelection(), cart: cart()
    }) || "").join("");
    return `<section class="pdp-related-section" id="${id}" aria-labelledby="${id}-title" data-pdp-rail><div class="container"><div class="pdp-section__head"><h2 id="${id}-title">${escapeHtml(title)}</h2><div class="pdp-rail-controls"><button type="button" data-rail-prev aria-label="Попередні товари: ${escapeHtml(title)}" aria-controls="${id}-products" disabled>←</button><button type="button" data-rail-next aria-label="Наступні товари: ${escapeHtml(title)}" aria-controls="${id}-products">→</button></div></div><div class="catalog-products pdp-related-products" id="${id}-products" tabindex="0" aria-labelledby="${id}-title">${cards}</div></div></section>`;
  }

  function bindPdpProductRails() {
    document.querySelectorAll("[data-pdp-rail]").forEach(rail => {
      if (rail.dataset.railBound) return;
      rail.dataset.railBound = "true";
      const track = rail.querySelector(".pdp-related-products");
      const prev = rail.querySelector("[data-rail-prev]");
      const next = rail.querySelector("[data-rail-next]");
      if (!track || !prev || !next) return;
      const update = () => {
        prev.disabled = track.scrollLeft <= 2;
        next.disabled = track.scrollLeft >= track.scrollWidth - track.clientWidth - 2;
      };
      const move = direction => track.scrollBy({ left: direction * track.clientWidth, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
      prev.addEventListener("click", () => move(-1));
      next.addEventListener("click", () => move(1));
      track.addEventListener("scroll", update, { passive: true });
      track.addEventListener("keydown", event => {
        if (event.target !== track || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        if (event.key === "Home" || event.key === "End") track.scrollTo({ left: event.key === "Home" ? 0 : track.scrollWidth, behavior: "instant" });
        else move(event.key === "ArrowLeft" ? -1 : 1);
      });
      if ("ResizeObserver" in window) new ResizeObserver(update).observe(track);
      update();
    });
  }

  function renderPdpMobileBuybar(view) {
    return `<div class="pdp-mobile-buybar" data-pdp-mobile-buybar aria-label="Швидка покупка"><div><span>${escapeHtml(view.purchase.statusLabel)}</span><strong>${view.purchase.amount ? salesUnits.price(view.purchase.amount, view.product, money) : "Ціну уточнюйте"}</strong></div>${renderPdpPrimaryAction(view, "pdp-buy--sticky")}</div>`;
  }

  window.sofievkaPdpComponents = Object.freeze({
    createViewModel: createPdpViewModel,
    gallery: renderPdpGallery,
    identity: renderPdpIdentity,
    price: renderPdpPrice,
    primaryAction: renderPdpPrimaryAction,
    purchase: renderPdpPurchase,
    keySpecifications: renderPdpKeySpecifications,
    trust: renderPdpTrust,
    overview: renderPdpOverview,
    specifications: renderPdpSpecifications,
    compatibility: renderPdpCompatibility,
    documents: renderPdpDocuments,
    productRail: renderPdpProductRail,
    mobileBuybar: renderPdpMobileBuybar
  });

  function renderProductMaster() {
    const id = currentProductId();
    const product = productById(id);
    const serverSeo = document.head.hasAttribute?.("data-seo-rendered");
    if (!product) {
      if (!serverSeo) document.title = "Товар не знайдено | ТД «Софіївка»";
      setNoindex();
      window.sofievkaProductSchema = null;
      return `<section class="pdp-missing"><div class="container">${crumbs("Товар не знайдено")}<span class="pdp-missing__code">404</span><h1>Товар не знайдено</h1><p>${id || productPathSlug() ? "Товару за цим посиланням немає в каталозі. Можливо, його прибрали або перейменували." : "У посиланні немає ідентифікатора товару."}</p><div><a class="button button--primary" href="/catalog">До каталогу</a><button class="text-link pdp-back" type="button" data-history-back>← Повернутися назад</button></div></div></section>`;
    }
    const canonicalPath = productUrl(product);
    if (!serverSeo) {
      document.title = shortSeoTitle(product.seo?.title || product.seoTitle || `${product.title} | ТД «Софіївка»`);
      const metaDescription = document.querySelector('meta[name="description"]');
      const productDescription = product.seo?.description || product.seoDescription;
      if (metaDescription && productDescription) metaDescription.setAttribute("content", productDescription);
      setCanonical(canonicalPath);
    }
    if (product.slug && location.pathname !== canonicalPath) {
      const params = new URLSearchParams(location.search);
      params.delete("id");
      const query = params.toString();
      history.replaceState(history.state, "", `${canonicalPath}${query ? `?${query}` : ""}${location.hash}`);
    }
    const view = createPdpViewModel(product);
    if (!serverSeo) {
      window.sofievkaProductSchema = productSchema(product, view, canonicalPath);
      window.dispatchEvent(new Event("sofievka:product-schema"));
    }
    const specificationCount = view.groups.reduce((total, group) => total + group.items.length, 0);
    const navItems = [
      ...(view.description ? [["overview", "Опис"]] : []),
      ...(view.groups.length ? [["specifications", `Характеристики (${specificationCount})`]] : []),
      ...(view.compatibility ? [["compatibility", "Сумісність"]] : []),
      ...(view.documents.length ? [["documents", `Документи (${view.documents.length})`]] : [])
    ];
    const mainImage = view.images[0] || "";
    return `<article class="pdp-master">
      <section class="pdp pdp-hero"><div class="container">${productCrumbs(product)}<div class="pdp__top">${renderPdpIdentity(view)}${renderPdpGallery(view)}${renderPdpPurchase(view)}${renderPdpTrust(view)}</div></div></section>
      ${navItems.length > 1 ? `<nav class="pdp-anchor-nav" aria-label="Розділи товару"><div class="container">${navItems.map(([anchor, label], index) => `<a href="#${anchor}" data-pdp-tab="${anchor}"${index === 0 ? ' class="is-active" aria-current="true"' : ""}>${label}</a>`).join("")}</div></nav>` : ""}
      <div class="pdp-detail-stack">${renderPdpOverview(view)}${renderPdpSpecifications(view)}${renderPdpCompatibility(view)}${renderPdpDocuments(view)}</div>
      ${renderPdpProductRail({ id: "compatible-products", title: "Сумісні товари", products: view.compatibleProducts })}
      ${renderPdpProductRail({ id: "accessories", title: "Аксесуари", products: view.accessories })}
      ${renderPdpProductRail({ id: "similar", title: "Схожі товари", products: view.similarProducts })}
      ${renderPdpProductRail({ id: "recently-viewed", title: "Ви переглядали", products: recentlyViewedProducts(product, view) })}
      ${renderPdpMobileBuybar(view)}
      ${mainImage ? `<dialog class="pdp-lightbox" data-gallery-dialog aria-label="Збільшене фото товару"><button type="button" data-gallery-close aria-label="Закрити збільшене фото">×</button>${view.images.length > 1 ? `<button class="pdp-lightbox__arrow pdp-lightbox__arrow--prev" type="button" data-gallery-prev aria-label="Попереднє фото" style="top:50%;right:auto;left:12px;transform:translateY(-50%)">←</button><button class="pdp-lightbox__arrow pdp-lightbox__arrow--next" type="button" data-gallery-next aria-label="Наступне фото" style="top:50%;transform:translateY(-50%)">→</button>` : ""}<img data-gallery-dialog-image src="${escapeHtml(mainImage)}" alt="${escapeHtml(product.title)}, збільшене фото"></dialog>` : ""}
    </article>`;
  }

  // schema.org Product for search engines (seo-schema.js puts it into the page). Offer only when the price is known.
  // In Supabase mode the page product is the raw RPC shape (pricing.amount, brandId, inventory.status), so every
  // field falls back to the adapted catalog product, the taxonomy and the PDP view the page itself shows.
  function productSchema(product, view, path) {
    const url = `${location.origin}${path}`;
    const adapted = CATALOG?.catalogProducts?.find(item => item.id === product.id) || {};
    const pick = (...values) => values.find(value => value !== undefined && value !== null && String(value).trim() !== "");
    const positive = value => Number(value) > 0 ? Number(value) : undefined;
    const price = pick(positive(view.purchase?.amount), positive(product.price), positive(product.pricing?.amount), positive(adapted.price));
    if (!price) return null;
    const status = pick(view.purchase?.status, product.availability, product.inventory?.status, adapted.availability);
    const availability = { in_stock: "InStock", out_of_stock: "OutOfStock", preorder: "PreOrder", discontinued: "Discontinued" }[status];
    const brand = pick(product.brand, adapted.brand, CATALOG?.brands?.find?.(item => item.id === product.brandId)?.name);
    const category = pick(product.primaryCategoryName, adapted.primaryCategoryName, CATALOG?.categoryById?.[product.primaryCategoryId]?.title);
    const description = String(pick(product.seo?.description, adapted.seo?.description, product.seoDescription, product.shortDescription, adapted.shortDescription, view.summary, view.description) || "").replace(/\s+/g, " ").trim();
    const images = (view.images || []).slice(0, 20).map(image => new URL(image, location.origin).href);
    const model = pick(product.model, adapted.model);
    const gtin = productGtin(product);
    return {
      "@context": "https://schema.org",
      "@type": "Product",
      name: product.title,
      url,
      sku: displaySku(product) || undefined,
      mpn: model && model !== product.title && model.length <= 70 && displaySku({ ...product, sku: model }) && !descriptiveModel(model) ? model : undefined,
      ...(gtin ? { gtin } : {}),
      ...(images.length ? { image: images } : {}),
      ...(description ? { description: decodeEntities(description).slice(0, 500) } : {}),
      ...(brand ? { brand: { "@type": "Brand", name: brand } } : {}),
      ...(category ? { category } : {}),
      ...(price ? { offers: { "@type": "Offer", url, price: String(price), priceCurrency: pick(product.currency, product.pricing?.currency, adapted.currency) || "UAH", itemCondition: "https://schema.org/NewCondition", ...(availability ? { availability: `https://schema.org/${availability}` } : {}), seller: { "@type": "Organization", name: "Торговий дім «Софіївка»" } } } : {})
    };
  }

  function renderSearchExtended() {
    const query = (new URLSearchParams(location.search).get("q") || "").trim();
    document.title = query ? `${query} — пошук | ТД «Софіївка»` : "Пошук по каталогу | ТД «Софіївка»";
    return `<section class="search-page-hero"><div class="container">${crumbs("Пошук")}<h1>${query ? `Результати пошуку: <span class="search-page-hero__query">«${escapeHtml(query)}»</span>` : "Пошук по каталогу"}</h1>${query ? "" : `<p>Введіть назву, бренд, модель або артикул.</p>`}</div></section><section class="page-section search-page-section"><div class="container"><form class="search-page-form" action="/search"><label for="search-page-query">Пошуковий запит</label><div><input id="search-page-query" name="q" type="search" value="${escapeHtml(query)}" placeholder="Наприклад, Ecosoft осмос або MO550MECOSTD"><button class="button button--primary" type="submit">Знайти</button></div></form><div class="search-page-results" data-search-page-results aria-live="polite"></div></div></section>`;
  }

  // 404.html: Vercel serves it with status 404 for any unknown address.
  function renderNotFound() {
    document.title = "Сторінку не знайдено | ТД «Софіївка»";
    setNoindex();
    const sections = (window.sofievkaCatalog?.activeSections || []).filter(section => window.sofievkaCatalog.countForSection(section.id) > 0);
    const sectionLinks = sections.length
      ? sections.map(section => `<a href="${escapeHtml(window.sofievkaCatalog.sectionUrl(section.id))}">${escapeHtml(section.name)} <span>${window.sofievkaCatalog.countForSection(section.id)}</span></a>`).join("")
      : `<a href="/catalog/heating">Опалення</a><a href="/catalog/water-supply">Водопостачання</a><a href="/catalog/water-treatment">Водопідготовка та очистка</a><a href="/catalog/sewerage">Каналізація та дренаж</a>`;
    return `<section class="page-hero page-hero--light not-found"><div class="container"><p class="page-kicker">Помилка 404</p><h1>Сторінку не знайдено</h1><p class="page-hero__lead">Посилання могло застаріти або адресу введено з помилкою. Спробуйте пошук або оберіть розділ каталогу.</p><form class="search-page-form not-found__search" action="/search"><label for="not-found-query">Пошук по каталогу</label><div><input id="not-found-query" name="q" type="search" placeholder="Назва, бренд, модель або артикул"><button class="button button--primary" type="submit">Знайти</button></div></form></div></section><section class="page-section page-section--compact"><div class="container"><div class="page-heading"><h2>Популярні розділи</h2></div><div class="brand-categories not-found__sections">${sectionLinks}<a href="/brands">Бренди</a></div><div class="not-found__links"><a class="button button--primary" href="/">На головну</a><a class="text-link" href="/contact">Зв’язатися з нами →</a></div></div></section>`;
  }

  function renderBrandExtended() {
    const pathSlug = location.pathname.split("/").filter(Boolean).pop()?.replace(/\.html$/, "");
    const slug = pathSlug && pathSlug !== "brand" ? pathSlug : new URLSearchParams(location.search).get("slug") || "ecosoft";
    const brands = [...new Set(PRODUCTS.map(product => product.brand))];
    const brand = brands.find(item => item.toLocaleLowerCase("en") === slug.toLocaleLowerCase("en"));
    if (!brand) return hero("Бренди", "Бренд не знайдено", "Перейдіть до переліку доступних виробників.", true) + `<section class="page-section"><div class="container"><a class="button button--primary" href="/brands">Усі бренди</a></div></section>`;
    document.title = `${brand} | ТД «Софіївка»`; setCanonical(`/brands/${encodeURIComponent(slug)}`);
    const allItems = PRODUCTS.filter(product => product.brand === brand);
    const categories = [...new Map(allItems.map(product => [product.primaryCategory, product.primaryCategoryName])).entries()];
    const params = new URLSearchParams(location.search);
    const selectedCategory = categories.some(([categorySlug]) => categorySlug === params.get("category")) ? params.get("category") : "";
    const items = selectedCategory ? allItems.filter(product => product.primaryCategory === selectedCategory) : allItems;
    const selectedName = categories.find(([categorySlug]) => categorySlug === selectedCategory)?.[1];
    const catalogLabel = allItems.every(product => product.category === "water") ? "каталогу очищення води" : "каталогу опалення";
    const categoryLinks = [
      `<a class="${selectedCategory ? "" : "is-active"}" href="/brands/${encodeURIComponent(slug)}#brand-products">Усі категорії <span>${allItems.length}</span></a>`,
      ...categories.map(([categorySlug, name]) => `<a class="${selectedCategory === categorySlug ? "is-active" : ""}" href="/brands/${encodeURIComponent(slug)}?category=${encodeURIComponent(categorySlug)}#brand-products">${escapeHtml(name)} <span>${allItems.filter(product => product.primaryCategory === categorySlug).length}</span></a>`)
    ].join("");
    return `<section class="brand-hero"><div class="container"><nav class="page-breadcrumbs" aria-label="Хлібні крихти"><a href="/brands">Бренди</a><span>→</span><span aria-current="page">${escapeHtml(brand)}</span></nav><p class="page-kicker">Виробник</p><h1>${escapeHtml(brand)}</h1><p>${allItems.length} товарів у ${categories.length} категоріях ${catalogLabel}.${brand === "Ecosoft" ? " Ключові параметри звірено з офіційним каталогом Ecosoft 2026." : ""}</p></div></section><section class="page-section page-section--compact"><div class="container brand-categories">${categoryLinks}</div></section><section class="page-section" id="brand-products"><div class="container"><div class="page-heading"><h2>${selectedName ? escapeHtml(selectedName) : `Товари ${escapeHtml(brand)}`}</h2><p>${selectedCategory ? `Знайдено ${items.length} товарів у вибраній категорії.` : "Оберіть категорію або перегляньте весь асортимент бренду."}</p></div><div class="catalog-products">${items.map(extendedProductCard).join("")}</div></div></section>`;
  }

  function compareRows(products) {
    const specs = products.map(product => new Map(window.sofievkaCatalogUI?.productCardAttributes ? window.sofievkaCatalogUI.productCardAttributes(product, 99) : featureEntries(product)));
    const labels = [...new Set(specs.flatMap(map => [...map.keys()]))];
    return labels.map(label => [label, specs.map(map => map.get(label) ?? "—")]);
  }
  function renderCompareExtended() {
    const queryIds = new URLSearchParams(location.search).get("ids");
    const requestedIds = (queryIds ? queryIds.split(",") : compareSelection()).filter(Boolean).slice(0, 4);
    const selected = requestedIds.map(productById).filter(Boolean);
    if (!selected.length) return hero("Порівняння", "Порівняння товарів", "Додайте товари кнопкою «Порівняти» на картці або сторінці товару.", true) + `<section class="page-section"><div class="container empty-state"><a class="button button--primary" href="/catalog">До каталогу</a></div></section>`;
    const compatible = selected.filter(product => product.compareType === selected[0].compareType);
    const skipped = selected.length - compatible.length;
    const cells = render => compatible.map(product => `<td>${render(product)}</td>`).join("");
    const head = compatible.map(product => `<th>${product.image ? `<img src="${escapeHtml(product.image)}" alt="${escapeHtml(product.title)}">` : ""}<span>${escapeHtml(product.brand)}</span><strong>${escapeHtml(product.shortTitle || product.title)}</strong><button class="compare-remove" type="button" data-compare-remove="${escapeHtml(product.id)}">Прибрати</button></th>`).join("");
    const rows = compareRows(compatible).map(([label, values]) => `<tr><th>${escapeHtml(label)}</th>${values.map(value => `<td>${escapeHtml(value)}</td>`).join("")}</tr>`).join("");
    const note = skipped ? `<p class="notice">${productCountLabel(skipped)} з іншої категорії не показано: порівнювати можна лише товари одного типу.</p>` : "";
    return hero("Порівняння", escapeHtml(compatible[0].primaryCategoryName || "Порівняння товарів"), "Поруч показані характеристики, ціна й наявність.", true) + `<section class="page-section"><div class="container">${note}<div class="compare-scroll"><table class="compare-table"><thead><tr><th>Параметр</th>${head}</tr></thead><tbody>${compatible.some(product => displaySku(product)) ? `<tr><th>Код товару</th>${cells(product => escapeHtml(displaySku(product) || "—"))}</tr>` : ""}${rows}<tr><th>Наявність</th>${cells(product => escapeHtml(product.availabilityLabel || "Наявність уточнюйте"))}</tr><tr><th>Ціна</th>${cells(product => Number(product.price) > 0 ? `<strong>${salesUnits.price(product.price, product, money)}</strong>` : "Ціну уточнюйте")}</tr><tr><th>Дія</th>${cells(product => `<a class="button button--secondary" href="${productUrl(product)}">Переглянути</a>`)}</tr></tbody></table></div><button class="button button--secondary compare-clear" type="button" data-compare-clear>Очистити порівняння</button></div></section>`;
  }
  function bindCompare() {
    document.querySelector("main")?.addEventListener("click", event => {
      const remove = event.target.closest("[data-compare-remove]");
      if (!remove && !event.target.closest("[data-compare-clear]")) return;
      saveCompare(remove ? compareSelection().filter(id => id !== remove.dataset.compareRemove) : []);
      if (new URLSearchParams(location.search).has("ids")) history.replaceState(null, "", "/compare");
      document.querySelector("main").innerHTML = renderCompareExtended();
    });
  }

  // Company pages: About, Solutions, Installation, Service, Delivery and payment, Contacts.
  // Icons: Tabler Icons outline (MIT, https://tabler.io/icons), drawn in the site's 1.5 stroke.
  const CO_ICONS = {
    "phone":"<path d=\"M5 4h4l2 5l-2.5 1.5a11 11 0 0 0 5 5l1.5 -2.5l5 2v4a2 2 0 0 1 -2 2a16 16 0 0 1 -15 -15a2 2 0 0 1 2 -2\"/>",
    "check":"<path d=\"M5 12l5 5l10 -10\"/>"
  };
  const coIcon = name => `<svg class="co-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${CO_ICONS[name] || ""}</svg>`;
  const coPhoto = (src, alt, className = "") => `<figure class="co-photo${className ? ` ${className}` : ""}"><img src="${src}" alt="${alt}" width="1536" height="1024" loading="lazy" decoding="async"></figure>`;
  const coSection = (content, { white = false, className = "" } = {}) => `<section class="page-section co-section${white ? " page-section--white" : ""}${className ? ` ${className}` : ""}"><div class="container">${content}</div></section>`;
  const coHeading = (title, lead = "") => `<div class="co-heading"><h2>${title}</h2>${lead ? `<p>${lead}</p>` : ""}</div>`;
  const coSteps = items => `<div class="co-steps"><div class="co-steps__head" aria-hidden="true"><span>Етап</span><span>Що відбувається</span><span>Результат</span></div><ol>${items.map(([title, text, result]) => `<li><h3>${title}</h3><p>${text}</p><p class="co-steps__result">${result}</p></li>`).join("")}</ol></div>`;
  const coRows = items => `<ul class="co-rows">${items.map(([title, text]) => `<li><h3>${title}</h3><p>${text}</p></li>`).join("")}</ul>`;
  const coChecks = items => `<ul class="co-checks">${items.map(item => `<li>${coIcon("check")}<span>${item}</span></li>`).join("")}</ul>`;

  function coCta(title, text, ownPhone = "") {
    const phone = ownPhone || siteSettings()?.stores?.find(store => store.phones?.length)?.phones[0] || "+38 (050) 358-22-84";
    const href = window.sofievkaSiteSettings?.phoneHref?.(phone) || `tel:${phone.replace(/[^+\d]/g, "")}`;
    return coSection(`<div class="co-cta"><div><h2>${title}</h2><p>${text}</p></div><div class="co-cta__actions"><a class="co-cta__phone" href="${escapeHtml(href)}">${coIcon("phone")}${escapeHtml(phone)}</a><a class="button button--primary" href="/contact#contact-form">Залишити заявку</a></div></div>`);
  }

  // The figure in the HTML is a first paint; the live catalogue count replaces it, rounded down to hundreds.
  async function refreshCatalogTotal() {
    const config = window.SOFIEVKA_CATALOG_CONFIG?.supabase;
    const node = root.querySelector?.("[data-catalog-total]");
    if (!config?.url || !config?.publishableKey || !node) return;
    try {
      const response = await fetch(`${config.url}/rest/v1/rpc/get_catalog_products`, {
        method: "POST",
        headers: { apikey: config.publishableKey, Authorization: `Bearer ${config.publishableKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ page_size: 1 }),
        signal: AbortSignal.timeout(10000)
      });
      const total = response.ok ? Number((await response.json())?.total) : 0;
      if (total < 100) return;
      const figure = `${new Intl.NumberFormat("uk-UA").format(Math.floor(total / 100) * 100)}+`;
      // While the figures count up (countUpFacts) the live total becomes the target of the count.
      if (node.dataset.count) node.dataset.count = figure;
      else node.textContent = figure;
    } catch { /* The first paint figure stays. */ }
  }

  // The /about figures count up from zero, fast, the first time they are on screen (at once on opening the page).
  // Each frame reads the target from data-count, so the live catalogue total can land mid-count.
  function countUpFacts() {
    const nodes = [...root.querySelectorAll(".co-facts dt")];
    if (!nodes.length || !("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const parse = text => ({ value: Number(String(text).replace(/\D/g, "")) || 0, suffix: /\+\s*$/.test(text) ? "+" : "", grouped: /\d\s\d/.test(text) });
    const show = (node, value) => {
      const target = parse(node.dataset.count);
      node.textContent = `${target.grouped ? new Intl.NumberFormat("uk-UA").format(value) : value}${target.suffix}`;
    };
    const run = node => {
      const start = performance.now();
      const step = now => {
        const progress = Math.min(1, (now - start) / 1200);
        if (progress < 1) {
          show(node, Math.round(parse(node.dataset.count).value * (1 - (1 - progress) ** 3)));
          requestAnimationFrame(step);
          return;
        }
        node.textContent = node.dataset.count;
        delete node.dataset.count;
      };
      requestAnimationFrame(step);
    };
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      observer.unobserve(entry.target);
      run(entry.target);
    }), { threshold: .5 });
    nodes.forEach(node => {
      node.dataset.count = node.textContent;
      show(node, 0);
      observer.observe(node);
    });
  }

  // Objects the company built and services; shared by /about and /portfolio.
  const COMPANY_PROJECTS = [
    ["/assets/images/projects/logistic-center.webp", "Логістичний центр, понад 30 000 м²", "Київ. Котельня на трьох котлах Viessmann по 1250 кВт із пальниками Weishaupt."],
    ["/assets/images/projects/office-logistic.webp", "Офісно-логістичний центр, понад 20 000 м²", "Київ. Чотири котли Viessmann по 750 кВт із пальниками Weishaupt."],
    ["/assets/images/projects/airport.webp", "Житомирський аеропорт", "Конденсаційні котли BAXI, радіатори й тепловентилятори Proton."],
    ["/assets/images/projects/domashniy.webp", "ЖК «Домашній-1»", "Житомир, понад 400 квартир. Опалення на котлах Nova Florida, сервіс усього комплексу."],
    ["/assets/images/projects/cathedral.webp", "Спасо-Преображенський собор", "Житомир. Твердопаливні котли Altep і SWaG, сталеві радіатори."],
    ["/assets/images/projects/agromat.webp", "Магазин «Агромат»", "Київ. Два пелетні котли OXI по 200 кВт: витрати на опалення зменшились уп’ятеро."]
  ];
  function projectListMarkup() {
    return `<ul class="co-projects">${COMPANY_PROJECTS.map(([image, name, work]) => `<li><img src="${image}" alt="${name}: обладнання на об’єкті" width="1280" height="853" loading="lazy" decoding="async"><h3>${name}</h3><p>${work}</p></li>`).join("")}</ul>`;
  }

  // /about: who we are with the figures and the showroom right under the headline, what a customer gets, objects,
  // brands, the catalogue sections and the shop. The article (two paragraphs, no heading of its own) is the part
  // /admin/pages edits; the rest is built here.
  const ABOUT_REASONS = [
    ["Офіційна продукція", "Лише обладнання з гарантією виробника та сервісною підтримкою в Україні. Допомагаємо з гарантійним зверненням."],
    ["2 роки гарантії на монтаж", "Гарантія на монтажні роботи, а на обладнання — гарантія виробника."],
    ["Власний сервісний центр", "Обслуговує котли та інженерні системи, зокрема після закінчення гарантії."],
    ["Підбір фахівцем", "Підбираємо за технічними параметрами й радимо перед покупкою. Фахівці регулярно навчаються у виробників."],
    ["Власне виробництво", "Виготовляємо комплектуючі для котельного обладнання."],
    ["Усе для монтажу й доставка", "Комплектуючі й аксесуари до основного обладнання в одному місці, доставка по всій Україні."]
  ];
  // Until the catalogue is there (the build's first paint) the sections come from this list.
  const ABOUT_SECTIONS = [
    ["heating", "Опалення", "Котли, циркуляційні насоси, бойлери, гідравліка та автоматика"],
    ["water-supply", "Водопостачання", "Свердловинні насоси, насосні станції, баки та автоматика"],
    ["water-treatment", "Водопідготовка та очистка", "Фільтри, зворотний осмос, пом’якшення, картриджі та УФ"],
    ["sewerage", "Каналізація та дренаж", "Дренажні, фекальні насоси та каналізаційні установки"],
    ["smart-home", "Розумний будинок і автоматизація", "Sinum, освітлення, реле, датчики та клімат"],
    ["climate", "Клімат", "Кондиціонери та туманоутворення"]
  ];
  function aboutSections() {
    const catalog = window.sofievkaCatalog;
    const live = Array.isArray(catalog?.activeSections) ? catalog.activeSections : [];
    if (!live.length) return ABOUT_SECTIONS.map(([slug, title, text]) => ({ title, text, href: `/catalog/${slug}` }));
    return live.map(section => ({ title: section.title || section.name, text: section.menuDescription || section.description || "", href: catalog.getCategoryPath?.(section.id) || `/catalog/${section.id}` }));
  }
  // Brands with products on sale, the recommended ones first (as on the homepage strip); before the catalogue
  // is there, the recommended brands stand in.
  function aboutBrands() {
    const registry = Array.isArray(window.sofievkaBrandRegistry) ? window.sofievkaBrandRegistry : [];
    const fallback = new Map(registry.map(brand => [brand.slug, brand]));
    const live = Array.isArray(window.sofievkaBrands) ? window.sofievkaBrands : registry;
    const catalog = window.sofievkaCatalog;
    const counted = typeof catalog?.countForBrand === "function";
    const rank = brand => (brand.featured ? brand.featuredOrder ?? 999 : Infinity);
    return live
      .map(brand => ({ ...fallback.get(brand.slug), ...brand, logo: brand.logo || fallback.get(brand.slug)?.logo || "" }))
      .filter(brand => brand.type === "catalog" && brand.visibility !== "hidden" && brand.logo
        && (counted ? catalog.countForBrand(brand.id || brand.slug) > 0 : brand.featured))
      .sort((first, second) => rank(first) - rank(second) || first.name.localeCompare(second.name, "uk"));
  }
  const coHeadingRow = (title, lead, href, label) => `<div class="co-heading-row">${coHeading(title, lead)}<a class="text-link" href="${href}">${label} <span aria-hidden="true">→</span></a></div>`;

  function renderAboutExtended() {
    const facts = [["2000", "рік заснування компанії"], ["4 500+", "реалізованих проєктів"], ["3 100+", "товарів у каталозі"], ["5 500+", "клієнтів"]];
    const brands = aboutBrands();
    const logoSrc = logo => (/^(https:\/\/|\/)/.test(logo) ? logo : `/${logo}`);
    const sectionSlug = href => String(href).split("?")[0].replace(/\/+$/, "").split("/").pop();
    return hero("Про компанію", "Про компанію", "")
      + coSection(`<div class="co-split co-about"><article class="prose"><p>«Софіївка» постачає та монтує обладнання для опалення, водопостачання, очищення води, каналізації, поливу й клімату. Підбираємо сумісні компоненти, запускаємо систему та обслуговуємо її після завершення гарантії.</p><p>Серед наших клієнтів власники будинків і квартир, забудовники, монтажники, проєктанти й архітектори. Ми розраховуємо на довгу співпрацю, тому радимо те, що підходить саме вашому об’єкту.</p></article><dl class="co-facts co-facts--plain">${facts.map(([value, label]) => `<div><dt${label === "товарів у каталозі" ? " data-catalog-total" : ""}>${value}</dt><dd>${label}</dd></div>`).join("")}</dl>${coPhoto("/assets/images/showroom.webp", "Торговий зал магазину з котлами, насосами й арматурою", "co-photo--tall")}</div>`, { className: "co-about-section" })
      + coSection(`${coHeading("Чому з нами просто")}<ul class="co-reasons">${ABOUT_REASONS.map(([title, text]) => `<li><h3>${title}</h3><p>${text}</p></li>`).join("")}</ul>`, { white: true })
      + coSection(`${coHeadingRow("Наші об’єкти", "Від квартири до логістичного центру. Кілька проєктів, які ми реалізували й обслуговуємо.", "/portfolio", "Усі об’єкти")}${projectListMarkup()}`)
      + (brands.length ? coSection(`${coHeadingRow("Бренди", "Співпрацюємо з виробниками, яким довіряємо.", "/brands", "Усі бренди")}<ul class="co-brand-logos">${brands.map(brand => `<li><a href="${escapeHtml(window.sofievkaCatalog?.brandUrl?.(brand.id || brand.slug) || `/brands/${brand.slug}`)}"><span class="brand-media${brand.logoTheme === "dark" ? " brand-media--dark" : ""}"><img src="${escapeHtml(logoSrc(brand.logo))}" alt="${escapeHtml(brand.name)}" loading="lazy" decoding="async"></span></a></li>`).join("")}</ul>`, { white: true }) : "")
      + coSection(`${coHeadingRow("Що ми продаємо", "Обладнання, комплектуючі й матеріали для монтажу.", "/catalog", "Увесь каталог")}<ul class="co-sections">${aboutSections().map(section => `<li><a href="${escapeHtml(section.href)}">${window.sofievkaCatalogUI?.sectionIcon?.(sectionSlug(section.href), "co-sections__icon") || ""}<strong>${escapeHtml(section.title)}</strong>${section.text ? `<small>${escapeHtml(section.text)}</small>` : ""}</a></li>`).join("")}</ul>`)
      + coSection(`<div class="co-visit"><div class="co-visit__intro"><h2>Приїжджайте в магазин</h2><p>Перед візитом уточніть наявність моделі: менеджер перевірить склад і підготує товар або консультацію. Або опишіть задачу — відповімо телефоном чи листом.</p></div><div class="co-visit__stores" data-site-stores>${contactStoresMarkup()}</div><div class="co-visit__actions"><div class="contact-routes" data-site-routes>${contactRoutesMarkup()}</div><a class="button button--secondary" href="/contact#contact-form">Залишити заявку</a></div></div>`, { className: "co-section--flush" });
  }

  // /installation: three facts under the headline, what we install, the objects we built (the proof), four steps and
  // the call to action. No tables: each block says one thing.
  const INSTALLATION_WORKS = [
    ["Котельні", "Виїжджаємо на об’єкт, оцінюємо приміщення, монтуємо й запускаємо котельне обладнання."],
    ["Опалення й тепла підлога", "Радіатори, колектори й контури теплої підлоги, поєднані з котельнею."],
    ["Водопостачання й каналізація", "Подача води й відведення стоків за інженерним проєктом."],
    ["Водоочищення", "Фільтри добираємо за аналізом води: жорсткістю, залізом та іншими показниками."],
    ["Приховані системи", "Опалення, водопровід, каналізація, кондиціювання й вентиляція, закладені ще під час будівництва."]
  ];
  const INSTALLATION_STEPS = [
    ["Заявка й виїзд", "Обговорюємо задачу. За потреби фахівець виїжджає на об’єкт і оцінює приміщення та обсяг робіт."],
    ["Проєкт і кошторис", "Пропонуємо, як побудувати систему, складаємо проєкт із кошторисом і укладаємо договір. Передоплата залежить від об’єкта."],
    ["Монтаж і запуск", "Монтуємо обладнання й мережі, беремо на себе логістику та пусконалагодження."],
    ["Здача й сервіс", "Проводимо інструктаж і паспортизацію, ставимо систему на сервіс. Залишок оплачуєте після здачі, гарантія на монтаж — 2 роки."]
  ];

  function renderInstallationExtended() {
    const facts = [["2 роки", "гарантії на монтажні роботи"], ["4 500+", "проєктів з 2000 року"], ["Власний сервіс", "запуск, обслуговування й ремонт"]];
    return hero("Монтаж", "Монтаж обладнання", "Проєктуємо, монтуємо й запускаємо інженерні системи по всій Україні. На монтажні роботи даємо гарантію 2 роки.")
      + coSection(`<dl class="co-facts co-facts--plain co-facts--three">${facts.map(([value, label]) => `<div><dt>${value}</dt><dd>${label}</dd></div>`).join("")}</dl>`, { className: "co-lead-section" })
      + coSection(`${coHeading("Що ми монтуємо")}<ul class="co-tiles">${INSTALLATION_WORKS.map(([title, text]) => `<li><h3>${title}</h3><p>${text}</p></li>`).join("")}</ul>`)
      + coSection(`${coHeadingRow("Наші об’єкти", "Котельні й системи, які ми змонтували й обслуговуємо.", "/portfolio", "Усі об’єкти")}${projectListMarkup()}`, { className: "co-section--flush" })
      + coSection(`${coHeading("Як проходить робота")}<ol class="co-flow">${INSTALLATION_STEPS.map(([title, text]) => `<li><h3>${title}</h3><p>${text}</p></li>`).join("")}</ol>`, { white: true })
      + coCta("Порахуємо монтаж для вашого об’єкта", "Надішліть фото, план або проєкт — повернемося з оцінкою робіт і вартості.");
  }

  // /service-center: the service phone right under the headline, what we do as tiles, the boiler brands, the parts
  // facts and what to prepare before calling (the article /admin/pages edits), then the call to action.
  const SERVICE_PHONE = "+38 (067) 412-02-55";
  const SERVICE_EMAIL = "sofievkaservise@gmail.com";
  const SERVICE_WORKS = [
    ["Введення в експлуатацію", "Перевіряємо монтаж, герметичність і заземлення, налаштовуємо пальник і режими. Складаємо акт і ставимо котел на гарантію."],
    ["Планове обслуговування", "Сезонне ТО: чистка, заміна фільтрів, перевірка режимів. Подовжує термін служби й обходиться дешевше за ремонт."],
    ["Діагностика й ремонт", "Знаходимо причину несправності, ремонтуємо або міняємо пальники й датчики. Ставимо оригінальні запчастини."]
  ];
  const SERVICE_BRANDS = ["Baxi", "Vaillant", "Buderus", "Westen", "Altep", "SWaG", "De Dietrich", "Baymak", "Protherm", "Nova Florida", "Termojet", "Focus"];

  function renderServiceCenterExtended() {
    const parts = [["6 місяців", "гарантії на придбані запчастини"], ["Власний склад", "запчастин до котлів популярних марок"], ["Оригінал", "деталі в наявності та під замовлення"]];
    return hero("Сервісний центр", "Сервісний центр", "Обслуговуємо й ремонтуємо газові, твердопаливні та електричні котли й теплові насоси. Майстри виїжджають по Києву та Київській області.")
      + coSection(`<div class="co-callout"><a class="button button--primary co-callout__call" href="tel:${SERVICE_PHONE.replace(/[^+\d]/g, "")}">${coIcon("phone")}${SERVICE_PHONE}</a><a class="co-callout__mail" href="mailto:${SERVICE_EMAIL}">${SERVICE_EMAIL}</a><span class="co-callout__area">Виїзд по Києву та Київській області</span></div>`, { className: "co-lead-section" })
      + coSection(`${coHeading("Що ми робимо")}<ul class="co-tiles co-tiles--three">${SERVICE_WORKS.map(([title, text]) => `<li><h3>${title}</h3><p>${text}</p></li>`).join("")}</ul>`)
      + coSection(`${coHeading("Котли, які ми обслуговуємо", "Працюємо з найпоширенішими в Україні марками, зокрема:")}<ul class="co-chips">${SERVICE_BRANDS.map(brand => `<li>${brand}</li>`).join("")}</ul>`, { white: true })
      + coSection(`${coHeading("Запчастини")}<dl class="co-facts co-facts--plain co-facts--three">${parts.map(([value, label]) => `<div><dt>${value}</dt><dd>${label}</dd></div>`).join("")}</dl><p class="co-facts__note">Постійним клієнтам — знижка на запчастини.</p>`)
      + coSection(`<div class="co-before"><article class="prose"><h2>Що надіслати</h2><ol><li>Фото шильдика й серійного номера.</li><li>Фото загального підключення без демонтажу корпусу.</li><li>Код помилки або точний опис індикації.</li><li>Коли й за яких умов виникає проблема.</li><li>Документ про покупку та запуск, якщо звернення гарантійне.</li></ol><h2>Чого не робити до консультації</h2><p>Не порушуйте пломби, не змінюйте налаштування без фіксації та не демонтуйте обладнання, якщо це може ускладнити діагностику або гарантійний розгляд.</p></article><p class="co-before__note">Умови гарантії на обладнання залежать від бренду та моделі. Збережіть документ про покупку й акт запуску. <a class="text-link" href="/warranty">Умови гарантії →</a></p></div>`, { white: true })
      + coCta("Обладнання потребує уваги?", "Не ремонтуйте котел самостійно — підкажемо наступний крок.", SERVICE_PHONE);
  }

  function renderSolutionsExtended() {
    const solutions = [
      ["heating-house", "/assets/images/solution-boiler-room.webp", "Котельня приватного будинку", "Обладнання для опалення й гарячої води, підібране під площу будинку та тип палива.", ["Котел або тепловий насос", "Бойлер чи буферна ємність", "Насосні групи й колектори", "Автоматика та група безпеки"], "/catalog/heating", "До каталогу опалення"],
      ["water-supply", "/assets/images/hero-water.webp", "Вода зі свердловини", "Стабільний тиск води в будинку від свердловини або колодязя.", ["Свердловинний чи поверхневий насос", "Гідроакумулятор і автоматика", "Запірна арматура", "Захист від сухого ходу"], "/catalog/water-supply", "До каталогу водопостачання"],
      ["water-treatment", "/assets/images/home-hero-ecosoft-water-v1.webp", "Чиста вода в домі", "Очищення від заліза, жорсткості й механічних домішок за результатами аналізу води.", ["Магістральні фільтри", "Пом’якшення та знезалізнення", "Зворотний осмос для питної води", "Картриджі й завантаження"], "/catalog/water-treatment", "До каталогу водопідготовки"],
      ["sewerage", "/assets/products/grundfos/97519841-main.webp", "Каналізація та дренаж", "Відведення стоків і ґрунтових вод там, де самопливом не вийде: підвал, котельня, санвузол нижче рівня каналізації.", ["Дренажні насоси", "Каналізаційні та фекальні насоси", "Каналізаційні установки", "Зворотні клапани й монтажні комплекти"], "/catalog/sewerage", "До каталогу каналізації", "co-photo--product"],
      ["smart-home", "/assets/images/home-hero-termojet-automation-v1.jpg", "Розумний будинок", "Світло, опалення, ролети й датчики безпеки в одній системі керування.", ["Центральний блок і панелі керування", "Освітлення, вимикачі й димери", "Керування ролетами та жалюзі", "Датчики, захист від протікання й терморегуляція"], "/catalog/smart-home", "До каталогу розумного будинку"],
      ["climate", "/assets/images/hero-climate.webp", "Клімат у приміщенні", "Охолодження й обігрів для квартири, будинку чи офісу.", ["Кондиціонери", "Вентиляція", "Монтажні комплекти", "Сервіс після запуску"], "/catalog/climate", "До каталогу клімату"]
    ];
    return hero("Комплексні рішення", "Готові рішення", "Комплекти обладнання під конкретну задачу: котельня, вода зі свердловини, очищення води, каналізація, розумний будинок, клімат.")
      + coSection(`<div class="co-solutions">${solutions.map(([id, src, title, text, items, href, label, photoClass = ""]) => `<article class="co-solution" id="${id}">${coPhoto(src, title, photoClass)}<div class="co-solution__body"><h2>${title}</h2><p>${text}</p>${coChecks(items)}<div class="co-actions"><a class="button button--secondary" href="${href}">${label}</a><a class="text-link" href="/contact#contact-form">Замовити підбір →</a></div></div></article>`).join("")}</div>`)
      + coSection(`${coHeading("Як ми збираємо комплект")}${coSteps([["Вихідні дані", "Надсилаєте площу, тип об’єкта, джерело води чи палива, фото або проєкт.", "Зрозуміла задача"], ["Підбір", "Узгоджуємо потужність, підключення й автоматику між собою.", "Склад комплекту"], ["Пропозиція", "Рахуємо кожну позицію й перевіряємо терміни постачання.", "Перелік із цінами й термінами"], ["Постачання", "Збираємо все одним замовленням і відправляємо на об’єкт.", "Комплект на об’єкті"]])}`, { white: true })
      + coCta("Не знайшли свій випадок?", "Опишіть об’єкт — запропонуємо комплект під нього.");
  }

  // /delivery: delivery and payment on one page (/payment redirects to #payment). How an order goes first, then the
  // delivery and payment options side by side with the card-payment warning, then the article /admin/pages edits.
  const ORDER_STEPS = [
    ["Оформлюєте замовлення", "На сайті, телефоном або в магазині."],
    ["Менеджер підтверджує", "Перевіряє наявність, ціну, строк і спосіб доставки та зв’язується з вами."],
    ["Оплачуєте й отримуєте", "Рахунком, при отриманні або в магазині, як погодили з менеджером."]
  ];
  const DELIVERY_OPTIONS = [
    ["Перевізником по Україні", "До відділення або за адресою, якщо це дозволяють габарити й правила перевізника.", "За тарифами перевізника"],
    ["Самовивіз", "З магазину в Софіївській Борщагівці, щойно весь комплект зібрано.", "Безкоштовно"],
    ["Великогабаритні вантажі", "Котли, баки, радіатори й довгомірні труби — вантажним перевезенням, за потреби в дерев’яному каркасі. Умови погоджуємо до оплати.", "Розраховуємо окремо"]
  ];
  const PAYMENT_OPTIONS = [
    ["Безготівковий рахунок", "Для фізичних осіб, ФОП і підприємств. Реквізити й строк резерву — у рахунку."],
    ["Оплата при отриманні", "Доступність залежить від товару, суми й правил перевізника."],
    ["Оплата в магазині", "Коли товар уже в точці видачі."]
  ];

  function renderDeliveryExtended() {
    const options = items => `<ul class="co-options">${items.map(([title, text, note]) => `<li><h3>${title}</h3>${note ? `<small>${note}</small>` : ""}<p>${text}</p></li>`).join("")}</ul>`;
    return hero("Покупцям", "Доставка й оплата", "Доставляємо по Україні перевізником або видаємо замовлення в магазині. Оплата після підтвердження менеджером.")
      + coSection(`<ol class="co-flow co-flow--three">${ORDER_STEPS.map(([title, text]) => `<li><h3>${title}</h3><p>${text}</p></li>`).join("")}</ol>`, { className: "co-lead-section" })
      + coSection(`<div class="co-pair"><section id="delivery-options" aria-labelledby="delivery-options-title"><h2 id="delivery-options-title">Доставка</h2>${options(DELIVERY_OPTIONS)}</section><section id="payment" aria-labelledby="payment-title"><h2 id="payment-title">Оплата</h2>${options(PAYMENT_OPTIONS)}<p class="co-warning"><strong>Онлайн-оплати карткою поки немає.</strong> Реквізити надсилаємо після підтвердження замовлення, не переказуйте гроші раніше.</p></section></div>`)
      + coSection(`<div class="co-before"><article class="prose"><h2>Що перевірити при отриманні</h2><ul><li>Кількість місць, цілісність упаковки й відсутність слідів удару або намокання.</li><li>Назву та модель на коробці, якщо вона доступна без пошкодження упаковки.</li><li>Комплектність за супровідними документами.</li><li>Пошкодження потрібно зафіксувати до завершення отримання за правилами перевізника.</li></ul><h2>Для підприємств і монтажних організацій</h2><p>Документи формуються за підтвердженими реквізитами та номенклатурою. Якщо об'єкт постачається частинами, порядок рахунків і відвантажень узгоджується до першої оплати.</p></article></div>`, { white: true })
      + coCta("Потрібно дізнатися вартість доставки?", "Назвіть місто й товар — порахуємо перед оформленням.");
  }

  function renderContactExtended() {
    return hero("Контакти", "Контакти", "Знайдемо товар за кодом, перевіримо сумісність або приймемо список обладнання на розрахунок.", true)
      + coSection(`<div class="co-contact"><div class="co-contact__side"><div class="co-contact__stores" data-site-stores>${contactStoresMarkup()}</div><section class="contact-store co-contact__service"><h2>Сервісний центр</h2><dl class="contact-details"><div><dt>Телефон</dt><dd><a href="tel:+380674120255">+38 (067) 412-02-55</a></dd></div><div><dt>Email</dt><dd><a href="mailto:sofievkaservise@gmail.com">sofievkaservise@gmail.com</a></dd></div></dl></section></div><div class="co-contact__map"><div class="contact-map__frame" data-site-map>${contactMapMarkup()}</div><div class="contact-routes" data-site-routes>${contactRoutesMarkup()}</div></div></div>`)
      + `<section class="page-section page-section--white co-section" id="contact-form"><div class="container co-contact-form"><div>${coHeading("Написати нам", "Опишіть задачу або вкажіть код товару — відповімо телефоном або листом.")}${coRows([["Назва або код товару", "Так ми швидше перевіримо наявність і ціну."], ["Тип об’єкта й задача", "Будинок, квартира, комерція; що саме потрібно."], ["Фото чи схема", "Шильдик, місце монтажу або список обладнання."], ["Місто й строк", "Щоб порахувати доставку й строк."]])}</div><form class="checkout-form lead-form" data-lead-form="contact" novalidate><section class="form-section">${leadFormFields({ messageLabel: "Ваш запит", submitLabel: "Надіслати звернення" })}</section></form></div></section>`;
  }

  function renderBuyersExtended() {
    const items = [["/delivery", "Доставка", "Способи отримання, перевірка вантажу та строки."], ["/delivery#payment", "Оплата", "Коли й за якими реквізитами оплачується замовлення."], ["/warranty", "Гарантія", "Документи, діагностика та маршрут звернення."], ["/returns", "Обмін і повернення", "Умови для товару належної якості та дії при пошкодженні."], ["/faq", "Часті запитання", "Короткі відповіді про підбір, покупку й сервіс."], ["/contact", "Контакти", "Телефони, графік і маршрут до магазину."]];
    return hero("Покупцям", "Усе важливе до замовлення", "Умови отримання, оплати, гарантії та повернення зібрані в одному розділі.", true) + `<section class="page-section"><div class="container buyer-help-grid">${items.map(([href, title, text], index) => `<a href="${href}"><span>0${index + 1}</span><h2>${title}</h2><p>${text}</p><b>Перейти →</b></a>`).join("")}</div></section>`;
  }

  function renderWarrantyExtended() {
    return hero("Після покупки", "Гарантія та сервісний маршрут", "Умови гарантії залежать від виробника, моделі, правильності монтажу та документів, що супроводжують конкретний товар.", true) + `<section class="page-section"><div class="container warranty-flow"><article><span>01</span><h2>Зберіть дані</h2><p>Модель, серійний номер, документ про покупку, дата монтажу та опис симптомів.</p></article><article><span>02</span><h2>Не розбирайте обладнання</h2><p>До погодження діагностики не порушуйте пломби й не змінюйте підключення.</p></article><article><span>03</span><h2>Передайте звернення</h2><p>Ми визначимо, чи потрібен продавець, сервісний партнер або виробник.</p></article><article><span>04</span><h2>Зафіксуйте результат</h2><p>Отримайте акт, висновок або інший документ за процедурою конкретного бренду.</p></article></div></section><section class="page-section page-section--white"><div class="container content-layout"><article class="prose"><h2>Що підготувати</h2><ul><li>Фото шильдика з моделлю та серійним номером.</li><li>Документ про покупку й гарантійний документ, якщо він передбачений.</li><li>Фото загального підключення та повідомлення на дисплеї.</li><li>Короткий опис: коли з'явився симптом і за яких умов.</li></ul><h2>Монтаж і гарантія</h2><p>Для частини технічно складного обладнання виробник може встановлювати вимоги до монтажу, першого запуску та обслуговування. Їх потрібно звірити з інструкцією та гарантійними умовами конкретної моделі до встановлення.</p><h2>Планове обслуговування</h2><p>Гарантія не замінює регламентне обслуговування. Фільтри, теплообмінники, рухомі вузли та системи відведення продуктів згоряння перевіряються за документацією виробника й умовами експлуатації.</p></article><aside class="aside-card"><h2>Потрібна діагностика?</h2><p>Надішліть модель, серійний номер і фото підключення — це допоможе визначити правильний маршрут.</p><a class="button button--primary" href="/service-center">До сервісного центру</a><div class="link-list"><a href="/returns">Обмін і повернення <span>→</span></a><a href="/contact">Контакти <span>→</span></a></div></aside></div></section>`;
  }

  function renderReturnsExtended() {
    return hero("Після покупки", "Обмін і повернення", "Порядок дій залежить від стану товару, його категорії, комплектності, документів і характеру звернення.", true) + `<section class="page-section"><div class="container return-scenarios"><article><p class="page-kicker">Товар належної якості</p><h2>Не встановлювався й не використовувався</h2><p>Для обміну важливо зберегти товарний вигляд, споживчі властивості, пломби, ярлики, комплектність і розрахунковий документ.</p></article><article><p class="page-kicker">Пошкодження при доставці</p><h2>Фіксуйте до завершення отримання</h2><p>Зробіть фото, повідомте представника перевізника та оформіть документи за його процедурою.</p></article><article><p class="page-kicker">Несправність</p><h2>Потрібна діагностика</h2><p>Не демонтуйте й не розбирайте товар без погодженого маршруту сервісного звернення.</p></article></div></section><section class="page-section page-section--white"><div class="container content-layout"><article class="prose"><h2>Строк для обміну товару належної якості</h2><p>Закон України «Про захист прав споживачів» передбачає право на обмін непродовольчого товару належної якості протягом 14 днів, не рахуючи дня купівлі, якщо продавець не оголосив триваліший строк і виконані встановлені законом умови.</p><p>Окремі товари та товари, виготовлені, нарізані або розкроєні під визначений покупцем розмір, можуть належати до переліку винятків. Перед прийманням рішення потрібно перевірити актуальну категорію конкретного товару.</p><h2>Як подати звернення</h2><ol><li>Повідомте номер документа про покупку та код товару.</li><li>Опишіть причину звернення й стан упаковки.</li><li>Додайте фото товару, комплекту, пломб і маркування.</li><li>Дочекайтеся погодження способу та адреси передачі товару.</li></ol><h2>Офіційні джерела</h2><ul><li><a href="https://zakon.rada.gov.ua/go/1023-12" target="_blank" rel="noreferrer">Закон України «Про захист прав споживачів»</a>.</li><li><a href="https://zakon.rada.gov.ua/laws/show/1243-2024-%D0%BF" target="_blank" rel="noreferrer">Актуальний перелік товарів, що не підлягають обміну або поверненню</a>.</li></ul></article><aside class="aside-card"><h2>Перед відправленням</h2><p>Не надсилайте товар без погодження. Спочатку потрібно визначити тип звернення та відповідальну сторону.</p><a class="button button--secondary" href="/contact">Оформити звернення</a><div class="link-list"><a href="/warranty">Гарантія <span>→</span></a><a href="/delivery">Доставка <span>→</span></a></div></aside></div></section>`;
  }

  function renderFaqExtended() {
    const groups = [
      ["Підбір", [["Що потрібно для підбору котла?", "Площа й тепловтрати, кількість точок гарячої води, тип димоходу, електроживлення, схема системи та бажана автоматика."], ["Як підібрати насос?", "Потрібні витрата, напір, монтажна довжина, діаметр приєднання, тип теплоносія й режим керування."], ["Можна замінити товар аналогом?", "Так, але лише після порівняння робочих параметрів, розмірів, підключень, керування та гарантійних умов."]]],
      ["Замовлення", [["Як підтверджуються ціни та наявність?", "Перед оплатою менеджер додатково перевіряє актуальну ціну, залишок і комплектність замовлення."], ["Коли замовлення вважається погодженим?", "Після підтвердження моделі, кількості, ціни, комплектності, способу оплати й доставки."], ["Чи можна замовити весь комплект?", "Так. Надішліть специфікацію або опис системи, щоб перевірити основне обладнання та монтажні компоненти."]]],
      ["Доставка і сервіс", [["Як дізнатися строк доставки?", "Менеджер перевіряє склад відвантаження, габарити й спосіб перевезення, після чого підтверджує орієнтовний строк."], ["Що робити при пошкодженні упаковки?", "Зафіксуйте пошкодження до завершення отримання та оформіть документи за процедурою перевізника."], ["Що потрібно для сервісного звернення?", "Модель, серійний номер, документ про покупку, опис симптомів і фото підключення або повідомлення на дисплеї."]]]
    ];
    return hero("Допомога", "Часті запитання", "Відповіді про підбір, замовлення, доставку, монтаж і сервіс.", true) + `<section class="page-section page-section--white"><div class="container faq-groups">${groups.map(([title, items]) => `<section><h2>${title}</h2><div class="faq-list">${items.map(([question, answer]) => `<details class="faq-item"><summary>${question}</summary><p>${answer}</p></details>`).join("")}</div></section>`).join("")}</div></section>`;
  }

  function renderPartnershipExtended() {
    return hero("Для професіоналів", "Закупівлі й комплектація за специфікацією", "Монтажникам, проєктантам і бізнесу — робота за кодами, перевірка аналогів, документи та узгоджені поставки.") + `<section class="page-section"><div class="container partner-capabilities"><article><span>01</span><h2>Специфікації</h2><p>Приймаємо PDF, XLSX або структурований список із кодами й кількістю.</p></article><article><span>02</span><h2>Технічна перевірка</h2><p>Звіряємо моделі, базові параметри та критичні точки сумісності.</p></article><article><span>03</span><h2>Поставка</h2><p>Фіксуємо резерв, партії, строки та спосіб передачі на об’єкт.</p></article><article><span>04</span><h2>Повторні замовлення</h2><p>Зберігаємо контекст об’єкта, щоб швидше відновити погоджений склад.</p></article></div></section><section class="page-section page-section--white"><div class="container content-layout"><article class="prose"><h2>Що надіслати для першого прорахунку</h2><ul><li>Назву або внутрішнє позначення об'єкта.</li><li>Коди, моделі, кількість і допустимі аналоги.</li><li>Бажаний строк та адресу або спосіб отримання.</li><li>Реквізити для рахунку після технічного погодження.</li></ul><h2>Як працюємо з аналогами</h2><p>Альтернатива не повинна змінювати проєкт непомітно. Ми позначаємо відмінності у приєднаннях, потужності, керуванні, монтажних розмірах та гарантійному маршруті.</p><h2>Комерційні умови</h2><p>Ціна залежить від бренду, обсягу, регулярності, способу оплати та логістики. Конкретні умови фіксуються у пропозиції, а не декларуються універсально на сторінці.</p></article><aside class="aside-card"><h2>Є файл специфікації?</h2><p>PDF або XLSX надішліть листом — у темі вкажіть об’єкт.</p><a class="button button--secondary" href="mailto:sofievkakyiv@ukr.net?subject=Специфікація%20об’єкта" data-site-primary-email>sofievkakyiv@ukr.net</a><div class="link-list"><a href="/installation">Монтаж <span>→</span></a><a href="/delivery">Поставка <span>→</span></a></div></aside></div></section><section class="page-section" id="specification"><div class="container"><form class="checkout-form lead-form" data-lead-form="partner_spec" novalidate><section class="form-section"><h2>Надіслати специфікацію на розрахунок</h2><p>Вставте коди й кількість — менеджер перевірить наявність, аналоги та повернеться з пропозицією.</p>${leadFormFields({ company: true, subject: true, spec: true, messageLabel: "Коментар: строки, допустимі аналоги, доставка", messageRequired: false, submitLabel: "Надіслати на розрахунок" })}</section></form></div></section>`;
  }

  function renderServicesExtended() {
    return hero("Послуги", "Підбір обладнання, монтаж і сервіс", "Надішліть перелік обладнання або опишіть об’єкт. Перевіримо сумісність, підготуємо кошторис і погодимо монтаж. Для встановленої системи можна замовити діагностику чи ремонт.") + `<section class="page-section"><div class="container service-hub-grid"><a href="/solutions"><span>01</span><h2>Комплектація системи</h2><p>Основне обладнання, автоматика, арматура й монтажні матеріали.</p><b>Детальніше →</b></a><a href="/installation"><span>02</span><h2>Монтаж і запуск</h2><p>Оцінка об’єкта, погоджений склад робіт і контрольований запуск.</p><b>Детальніше →</b></a><a href="/service-center"><span>03</span><h2>Сервісний центр</h2><p>Діагностика, гарантійний маршрут і планове обслуговування.</p><b>Детальніше →</b></a><a href="/partnership"><span>04</span><h2>Для професіоналів</h2><p>Специфікації, документи та поетапні поставки на об’єкт.</p><b>Детальніше →</b></a></div></section>`;
  }

  function renderBlogExtended() {
    const cards = [["Підбір", "Що підготувати для підбору циркуляційного насоса", "Робоча точка, монтажна довжина та режим керування.", "/assets/images/product-pump.webp"], ["Опалення", "Чому потужність котла — лише початок", "Димохід, гідравліка, гаряча вода й автоматика.", "/assets/images/hero-heating.webp"], ["Доставка", "Як прийняти технічне обладнання", "Упаковка, модель, комплектність і фіксація пошкоджень.", "/assets/images/article-technician.webp"], ["Вода", "Які дані потрібні для системи зі свердловини", "Дебіт, рівні води, витрата, тиск і якість води.", "/assets/images/hero-water.webp"], ["Клімат", "Де закінчується онлайн-підбір кондиціонера", "Теплоприпливи, траса, дренаж і місця блоків.", "/assets/images/hero-climate.webp"], ["Сервіс", "Що сфотографувати перед зверненням", "Шильдик, підключення, індикацію та умови появи помилки.", "/assets/images/showroom.webp"]];
    return hero("Практичні матеріали", "Корисно знати до покупки", "Короткі технічні орієнтири для вибору, отримання та експлуатації інженерного обладнання.", true) + `<section class="page-section"><div class="container article-grid article-grid--expanded">${cards.map(([kicker, title, text, image]) => `<article class="article-preview"><img src="${image}" alt="" loading="lazy"><div><span>${kicker}</span><h2>${title}</h2><p>${text}</p><a href="/contact">Поставити запитання →</a></div></article>`).join("")}</div></section>`;
  }

  function renderPortfolioExtended() {
    return hero("Наші об’єкти", "Реалізовані об’єкти", "Котельні, опалення та сервіс, які ми змонтували й обслуговуємо: від житлового комплексу до логістичного центру.")
      + coSection(projectListMarkup())
      + `<section class="page-section" hidden><div class="container"><h2>Розбори задач</h2></div><div class="container portfolio-showcase"><article class="portfolio-lead" hidden></article></div></section>`
      + coCta("Є схожий об’єкт?", "Надішліть опис, схему або специфікацію — підберемо обладнання й порахуємо монтаж.");
  }

  // post.html (/blog/<slug>, /portfolio/<slug>): a neutral frame that site-posts.js fills.
  function renderPostTemplate() {
    const isCase = location.pathname.startsWith("/portfolio/") || new URLSearchParams(location.search).get("kind") === "case";
    const listTitle = isCase ? "Інженерні задачі" : "Корисно знати";
    const listHref = isCase ? "/portfolio" : "/blog";
    return `<section class="page-hero page-hero--light post-hero"><div class="container"><nav class="page-breadcrumbs" aria-label="Хлібні крихти"><a href="/">Головна</a><span>/</span><a href="${listHref}" data-post-list-link="crumb">${listTitle}</a><span>/</span><span aria-current="page" data-post-current>Матеріал</span></nav><div class="page-hero__grid"><div><p class="page-kicker" data-post-kicker>${listTitle}</p><h1 data-post-title>Завантажуємо матеріал…</h1></div><p class="page-hero__lead" data-post-lead></p></div><p class="post-meta" data-post-meta hidden></p></div></section><section class="page-section page-section--white"><div class="container content-layout post-layout"><div class="post-main"><figure class="post-cover" data-post-cover hidden></figure><article class="prose post-body" data-post-body></article><div class="post-gallery" data-post-gallery hidden></div></div><aside class="aside-card post-aside"><dl class="post-facts" data-post-facts hidden></dl><p class="page-kicker">Ваш об’єкт</p><h2>Є схожа задача?</h2><p>Надішліть опис, схему або специфікацію — підкажемо, яких даних бракує для наступного кроку.</p><a class="button button--primary" href="/contact">Передати задачу</a><div class="link-list"><a href="${listHref}" data-post-list-link="back">← ${listTitle}</a><a href="/solutions">Комплексні рішення <span>→</span></a></div></aside></div></section><section class="page-section" data-post-more hidden><div class="container"><h2 class="post-more__title">Інші матеріали</h2><div class="article-grid article-grid--expanded" data-post-more-list></div></div></section>`;
  }

  async function bindExtendedPage(name) {
    if (["catalog", "brand", "heating", "water-supply", "plumbing", "climate"].includes(name) && window.sofievkaCatalogUI) {
      window.sofievkaCatalogUI.bind({ pageName: name, productCard: extendedProductCard });
      return;
    }
    if (name !== "catalog") bindPage(name);
    if (name === "compare") bindCompare();
    if (name === "contact") prefillProductRequest();

    if (name === "catalog") {
      document.querySelector('[data-filter-key="availability"]')?.closest(".filter-group")?.insertAdjacentHTML("afterend", `<div class="filter-group"><strong>Тип встановлення</strong><label><input type="checkbox" value="under-sink" data-filter-key="installation"> Під мийку</label></div>`);
      let params = new URLSearchParams(location.search);
      const pathSlug = location.pathname.startsWith("/catalog/water-treatment/") ? location.pathname.split("/").filter(Boolean).pop() : "";
      const legacyTypeMap = { "reverse-osmosis": "reverse-osmosis", "flow-filters": "flow-filters", "mainline-filters": "mainline-filters-housings", "water-filter-cartridges": "drinking-system-cartridges", "mainline-cartridges": "mainline-cartridges", "filter-media": "filter-media", horeca: "" };
      let activeType = WATER.categoryBySlug[pathSlug] ? pathSlug : (legacyTypeMap[params.get("type")] || "");
      let sort = params.get("sort") || "popular";
      let visibleCount = 24;
      const productRoot = document.querySelector("[data-catalog-products]");
      const count = document.querySelector("[data-result-count]");
      const inputs = [...document.querySelectorAll("[data-filter-key]")];
      const priceMin = document.querySelector("[data-price-min]");
      const priceMax = document.querySelector("[data-price-max]");
      const loadMore = document.querySelector("[data-load-more]");
      const filterPanel = document.querySelector("[data-filter]");
      const activeRoot = document.querySelector("[data-active-filters]");
      const title = document.querySelector("[data-catalog-title]");
      const sortSelect = document.querySelector("[data-catalog-sort]");

      const valuesFor = key => (params.get(key) || "").split(",").filter(Boolean);
      const restoreControls = () => {
        inputs.forEach(input => { input.checked = valuesFor(input.dataset.filterKey).includes(input.value); });
        if (priceMin) priceMin.value = params.get("priceMin") || "";
        if (priceMax) priceMax.value = params.get("priceMax") || "";
        sort = params.get("sort") || "popular"; if (sortSelect) sortSelect.value = sort;
      };
      const writeUrl = (push = true) => {
        const next = new URLSearchParams();
        const keys = [...new Set(inputs.map(input => input.dataset.filterKey))];
        keys.forEach(key => { const values = inputs.filter(input => input.dataset.filterKey === key && input.checked).map(input => input.value); if (values.length) next.set(key, values.join(",")); });
        if (priceMin?.value) next.set("priceMin", priceMin.value);
        if (priceMax?.value) next.set("priceMax", priceMax.value);
        if (sort !== "popular") next.set("sort", sort);
        if (params.get("q")) next.set("q", params.get("q"));
        params = next;
        const path = waterCategoryUrl(activeType);
        const url = `${path}${next.toString() ? `?${next}` : ""}`;
        history[push ? "pushState" : "replaceState"]({}, "", url);
        const canonical = document.querySelector('link[rel="canonical"]'); if (canonical) canonical.href = `https://sofievka.vercel.app${path}`;
      };

      const render = () => {
        const selected = Object.fromEntries([...new Set(inputs.map(input => input.dataset.filterKey))].map(key => [key, inputs.filter(input => input.dataset.filterKey === key && input.checked).map(input => input.value)]));
        const query = (params.get("q") || "").trim().toLocaleLowerCase("uk");
        const min = Number(priceMin?.value || 0); const max = Number(priceMax?.value || Infinity);
        const result = WATER_PRODUCTS.filter(product => (!activeType || product.primaryCategory === activeType) && product.price >= min && product.price <= max && (!query || `${product.title} ${product.sku} ${product.primaryCategoryName} ${product.description}`.toLocaleLowerCase("uk").includes(query)) && Object.entries(selected).every(([key, values]) => !values.length || values.includes(key === "brand" ? product.brand.toLocaleLowerCase("en") : key === "availability" ? product.availability : product.features?.[key])));
        if (sort === "price-asc") result.sort((first, second) => first.price - second.price);
        if (sort === "price-desc") result.sort((first, second) => second.price - first.price);
        if (sort === "name") result.sort((first, second) => first.title.localeCompare(second.title, "uk"));
        productRoot.classList.remove("is-loading");
        productRoot.innerHTML = !WATER_PRODUCTS.length ? `<div class="catalog-empty"><span aria-hidden="true">!</span><h2>Не вдалося завантажити товари</h2><p>Перевірте з’єднання та оновіть сторінку.</p><button class="button button--primary" type="button" onclick="location.reload()">Спробувати ще раз</button></div>` : result.length ? result.slice(0, visibleCount).map(extendedProductCard).join("") : `<div class="catalog-empty"><span aria-hidden="true">0</span><h2>Нічого не знайдено</h2><p>Змініть або очистіть активні фільтри.</p><button class="button button--primary" type="button" data-empty-clear>Очистити фільтри</button></div>`;
        count.textContent = result.length;
        title.textContent = activeType ? WATER.categoryBySlug[activeType]?.name || "Каталог товарів" : "Усе обладнання";
        filterPanel.dataset.activeCategory = activeType;
        const chips = [];
        if (activeType) chips.push(`<a href="/catalog/water-treatment">${escapeHtml(WATER.categoryBySlug[activeType]?.name)} <span aria-hidden="true">×</span></a>`);
        inputs.filter(input => input.checked).forEach(input => chips.push(`<button type="button" data-remove-filter="${escapeHtml(input.dataset.filterKey)}" data-remove-value="${escapeHtml(input.value)}">${escapeHtml(input.parentElement.textContent.trim())} <span aria-hidden="true">×</span></button>`));
        if (priceMin?.value) chips.push(`<button type="button" data-remove-price="priceMin">Від ${escapeHtml(priceMin.value)} грн <span>×</span></button>`);
        if (priceMax?.value) chips.push(`<button type="button" data-remove-price="priceMax">До ${escapeHtml(priceMax.value)} грн <span>×</span></button>`);
        activeRoot.innerHTML = chips.length ? `${chips.join("")}<button class="active-filters__clear" type="button" data-filter-clear>Очистити все</button>` : "";
        if (loadMore) {
          loadMore.hidden = visibleCount >= result.length;
          loadMore.textContent = `Показати ще (${Math.min(24, Math.max(0, result.length - visibleCount))})`;
        }
      };

      const update = () => { visibleCount = 24; writeUrl(); render(); };
      inputs.forEach(input => input.addEventListener("change", update));
      [priceMin, priceMax].forEach(input => input?.addEventListener("change", update));
      sortSelect?.addEventListener("change", event => { sort = event.target.value; update(); });
      document.addEventListener("click", event => {
        if (event.target.closest("[data-filter-clear], [data-empty-clear]")) { inputs.forEach(input => { input.checked = false; }); if (priceMin) priceMin.value = ""; if (priceMax) priceMax.value = ""; params = new URLSearchParams(); activeType = ""; writeUrl(); render(); }
        const remove = event.target.closest("[data-remove-filter]"); if (remove) { const input = inputs.find(item => item.dataset.filterKey === remove.dataset.removeFilter && item.value === remove.dataset.removeValue); if (input) input.checked = false; update(); }
        const removePrice = event.target.closest("[data-remove-price]"); if (removePrice) { const input = removePrice.dataset.removePrice === "priceMin" ? priceMin : priceMax; if (input) input.value = ""; update(); }
      });
      const setFilterOpen = open => { filterPanel.classList.toggle("is-open", open); document.querySelector("[data-filter-toggle]")?.setAttribute("aria-expanded", String(open)); document.body.classList.toggle("filter-drawer-open", open); };
      document.querySelector("[data-filter-toggle]")?.addEventListener("click", () => setFilterOpen(true));
      document.querySelector("[data-filter-close]")?.addEventListener("click", () => setFilterOpen(false));
      loadMore?.addEventListener("click", () => { visibleCount += 24; render(); });
      window.addEventListener("popstate", () => { params = new URLSearchParams(location.search); const slug = location.pathname.startsWith("/catalog/water-treatment/") ? location.pathname.split("/").filter(Boolean).pop() : ""; activeType = WATER.categoryBySlug[slug] ? slug : ""; restoreControls(); visibleCount = 24; render(); });
      restoreControls();
      if (params.get("category") === "water" || params.has("type")) writeUrl(false);
      requestAnimationFrame(render);
    }

    if (name === "search") {
      const query = (new URLSearchParams(location.search).get("q") || "").trim();
      const root = document.querySelector("[data-search-page-results]");
      if (!root) return;
      if (!query) {
        root.innerHTML = `<div class="empty-state search-empty"><span aria-hidden="true">⌕</span><h2>Пошук по каталогу</h2><p>Введіть назву, бренд, модель або артикул.</p></div>`;
      } else {
        let found;
        if (window.sofievkaCatalogScopedDataSource) {
          root.innerHTML = `<div class="catalog-products is-loading" aria-busy="true">${Array.from({ length: 6 }, () => `<div class="product-skeleton" aria-hidden="true"><i></i><b></b><span></span><span></span></div>`).join("")}</div>`;
          try {
            found = await window.sofievkaCatalogScopedDataSource.search(query, { productLimit: 48, categoryLimit: 8, brandLimit: 8, seriesLimit: 8 });
            window.sofievkaRegisterScopedProducts(found.products);
          } catch (error) {
            console.error("Scoped search page failed", error);
            root.innerHTML = `<div class="empty-state search-empty" role="alert"><span aria-hidden="true">!</span><h2>Пошук тимчасово недоступний</h2><p>Перевірте з’єднання та спробуйте ще раз.</p><button class="button button--primary" type="button" onclick="location.reload()">Спробувати ще раз</button></div>`;
            return;
          }
        } else found = window.sofievkaCatalogSearch?.search(query) || { products: [], totalProducts: 0, categories: [], brands: [] };
        if (!found.totalProducts) {
          window.sofievkaSiteSettings?.trackEmptySearch?.();
          root.innerHTML = `<div class="empty-state search-empty"><h2>За запитом «${escapeHtml(query)}» нічого не знайдено</h2><p>Спробуйте пошук за артикулом або надішліть модель менеджеру для підбору аналога.</p><div class="search-empty__actions"><a class="button button--primary" href="/contact?intent=selection#contact-form">Попросити про підбір</a><a href="/catalog">До каталогу</a></div></div>`;
        } else {
          const related = [...found.categories.slice(0, 3).map(hit => `<a href="${escapeHtml(hit.href || CATALOG.categoryUrl(hit.entity.id))}"><span>Категорія</span>${escapeHtml(hit.entity.title)} <small>${productCountLabel(hit.count)}</small></a>`), ...found.brands.slice(0, 2).map(hit => `<a href="${escapeHtml(hit.href || CATALOG.brandUrl(hit.entity.id))}"><span>Бренд</span>${escapeHtml(hit.entity.name)} <small>${productCountLabel(hit.count)}</small></a>`)].join("");
          let visible = 24;
          // The search returns at most 48 products: «Показати ще» only while loaded products remain
          // hidden; past that, a hint to narrow the query or open a category (final audit AUD-024).
          const moreMarkup = () => {
            const loaded = found.products.length;
            if (visible < loaded) return `<div class="catalog-more"><button class="button button--secondary" type="button" data-search-more>Показати ще (${Math.min(24, loaded - visible)})</button></div>`;
            if (found.totalProducts > loaded) return `<div class="catalog-more" data-search-more-hint><p>Показано ${Math.min(visible, loaded)} з ${found.totalProducts}. Уточніть запит (модель, артикул, потужність) або відкрийте категорію${related ? " вище" : ` у <a href="/catalog">каталозі</a>`}.</p></div>`;
            return "";
          };
          const renderProducts = () => {
            root.innerHTML = `<div class="search-result-head"><div><h2>${productCountLabel(found.totalProducts)}</h2></div><a href="/catalog">Увесь каталог →</a></div>${related ? `<nav class="search-related" aria-label="Пов’язані категорії та бренди">${related}</nav>` : ""}<div class="catalog-products">${found.products.slice(0, visible).map(extendedProductCard).join("")}</div>${moreMarkup()}`;
            window.sofievkaCatalogUI?.trackProductImages(root);
            root.querySelector("[data-search-more]")?.addEventListener("click", () => { visible += 24; renderProducts(); });
          };
          renderProducts();
        }
      }
    }
    if (name === "product") {
      const id = currentProductId();
      const viewedProduct = productById(id);
      if (viewedProduct) window.sofievkaSiteSettings?.trackCommerce?.("view_item", [{ product: viewedProduct }]);
      bindPdpProductRails();
      if (id && productById(id)) { let viewed = []; try { viewed = JSON.parse(localStorage.getItem("sofievka-viewed")) || []; } catch {} localStorage.setItem("sofievka-viewed", JSON.stringify([id, ...(Array.isArray(viewed) ? viewed : []).filter(item => item !== id)].slice(0, VIEWED_HISTORY_LIMIT))); }
      const galleryMain = document.querySelector("[data-gallery-main]");
      const galleryImage = document.querySelector("[data-gallery-main-image]");
      const galleryThumbs = [...document.querySelectorAll("[data-gallery-thumb]")];
      const galleryCounter = document.querySelector("[data-gallery-counter]");
      const galleryDialog = document.querySelector("[data-gallery-dialog]");
      const dialogImage = document.querySelector("[data-gallery-dialog-image]");
      document.querySelectorAll("[data-gallery-zoom], [data-gallery-open]").forEach(control => control.addEventListener("click", () => galleryDialog?.showModal()));
      document.querySelector("[data-gallery-close]")?.addEventListener("click", () => galleryDialog?.close());
      galleryDialog?.addEventListener("click", event => { if (event.target === galleryDialog) galleryDialog.close(); });
      const selectGalleryImage = index => {
        if (!galleryImage) return;
        const normalizedIndex = (index + galleryThumbs.length) % galleryThumbs.length;
        const thumb = galleryThumbs[normalizedIndex];
        if (!thumb) return;
        galleryMain?.classList.remove("is-fallback");
        galleryThumbs.forEach(item => { item.classList.remove("is-active"); item.setAttribute("aria-pressed", "false"); });
        thumb.classList.add("is-active");
        thumb.setAttribute("aria-pressed", "true");
        thumb.scrollIntoView({ block: "nearest", inline: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        if (galleryCounter) galleryCounter.textContent = `${normalizedIndex + 1} / ${galleryThumbs.length}`;
        galleryImage.style.opacity = "0";
        requestAnimationFrame(() => {
          galleryImage.src = thumb.dataset.gallerySrc;
          galleryImage.alt = thumb.dataset.galleryAlt;
          galleryImage.hidden = false;
          if (dialogImage) { dialogImage.src = thumb.dataset.gallerySrc; dialogImage.alt = `${thumb.dataset.galleryAlt}, збільшене фото`; }
          galleryImage.addEventListener("load", () => { galleryImage.style.opacity = "1"; galleryImage.hidden = false; galleryMain?.classList.remove("is-fallback"); }, { once: true });
          galleryImage.addEventListener("error", () => { galleryImage.hidden = true; galleryMain?.classList.add("is-fallback"); }, { once: true });
          if (galleryImage.complete) galleryImage.style.opacity = "1";
        });
      };
      galleryThumbs.forEach((thumb, index) => thumb.addEventListener("click", () => selectGalleryImage(index)));
      // Arrows on the photo and in the zoomed view (lightbox), plus ←/→ keys in both (AUD-059).
      const stepGallery = step => { if (galleryThumbs.length > 1) selectGalleryImage(Math.max(0, galleryThumbs.findIndex(item => item.classList.contains("is-active"))) + step); };
      document.querySelectorAll("[data-gallery-prev]").forEach(button => button.addEventListener("click", () => stepGallery(-1)));
      document.querySelectorAll("[data-gallery-next]").forEach(button => button.addEventListener("click", () => stepGallery(1)));
      const galleryKeys = event => {
        if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
        if (event.target.closest?.("input, textarea, select")) return;
        event.preventDefault();
        stepGallery(event.key === "ArrowLeft" ? -1 : 1);
      };
      galleryDialog?.addEventListener("keydown", galleryKeys);
      document.querySelector("[data-product-gallery]")?.addEventListener("keydown", galleryKeys);

      const quantityInput = document.querySelector("[data-product-qty]");
      const normalizeQuantity = value => Math.min(CART_MAX_QUANTITY, Math.max(1, Math.round(Number(value) || 1)));
      document.querySelectorAll("[data-pdp-qty-change]").forEach(button => button.addEventListener("click", () => {
        if (!quantityInput) return;
        quantityInput.value = normalizeQuantity(Number(quantityInput.value) + Number(button.dataset.pdpQtyChange));
      }));
      quantityInput?.addEventListener("change", () => { quantityInput.value = normalizeQuantity(quantityInput.value); });

      document.querySelector("[data-copy-sku]")?.addEventListener("click", async event => {
        const value = event.currentTarget.dataset.copySku || "";
        try {
          if (!navigator.clipboard?.writeText) throw new Error("Clipboard API unavailable");
          await navigator.clipboard.writeText(value);
        } catch {
          const field = document.createElement("textarea");
          field.value = value;
          field.setAttribute("readonly", "");
          field.style.position = "fixed";
          field.style.opacity = "0";
          document.body.append(field);
          field.select();
          document.execCommand("copy");
          field.remove();
        }
        toast("Артикул скопійовано");
      });

      const modules = [...document.querySelectorAll("[data-pdp-module]")];
      const mobileModules = window.matchMedia ? window.matchMedia("(max-width: 620px)") : { matches: false, addEventListener() {} };
      const tabLinks = [...document.querySelectorAll("[data-pdp-tab]")];
      const detailStack = document.querySelector(".pdp-detail-stack");
      if (tabLinks.length && detailStack) {
        // Description, specifications and documents follow each other; the bar jumps to a section and marks the
        // one on screen (the specifications used to hide behind a tab).
        modules.forEach(module => { module.open = true; });
        const nav = document.querySelector(".pdp-anchor-nav");
        const markActive = id => tabLinks.forEach(link => {
          const active = link.dataset.pdpTab === id;
          link.classList.toggle("is-active", active);
          if (active) link.setAttribute("aria-current", "true"); else link.removeAttribute("aria-current");
        });
        const jumpTo = id => {
          const target = document.getElementById(id);
          if (!target) return;
          const offset = (nav ? nav.offsetHeight + (parseFloat(getComputedStyle(nav).top) || 0) : 0) - 1;
          window.scrollTo({ top: Math.max(0, target.getBoundingClientRect().top + window.scrollY - offset), behavior: "smooth" });
          markActive(id);
          history.replaceState(history.state, "", `#${id}`);
        };
        tabLinks.forEach(link => link.addEventListener("click", event => { event.preventDefault(); jumpTo(link.dataset.pdpTab); }));
        document.querySelectorAll("[data-pdp-jump]").forEach(link => link.addEventListener("click", event => { event.preventDefault(); jumpTo(link.dataset.pdpJump); }));
        const sections = tabLinks.map(link => document.getElementById(link.dataset.pdpTab)).filter(Boolean);
        const spy = () => {
          const line = (nav ? nav.getBoundingClientRect().bottom : 0) + 24;
          const current = sections.filter(section => section.getBoundingClientRect().top <= line).pop() || sections[0];
          if (current) markActive(current.id);
        };
        let spyQueued = false;
        window.addEventListener("scroll", () => { if (!spyQueued) { spyQueued = true; requestAnimationFrame(() => { spyQueued = false; spy(); }); } }, { passive: true });
      } else {
        const setModuleMode = () => modules.forEach((module, index) => { module.open = mobileModules.matches ? index === 0 : true; });
        setModuleMode();
        mobileModules.addEventListener?.("change", setModuleMode);
      }
      // A shared link such as /product/…#documents: the page is rendered by script, so the browser's own
      // jump to the anchor has already missed; scroll to the section below the sticky tabs (AUD-059).
      const hashTarget = /^#[\w-]+$/.test(location.hash) ? document.getElementById(location.hash.slice(1)) : null;
      if (hashTarget && hashTarget.closest(".pdp-detail-stack")) {
        if (hashTarget.tagName === "DETAILS") hashTarget.open = true;
        const scrollToHash = () => {
          const nav = document.querySelector(".pdp-anchor-nav");
          // Looked up every time: a second render replaces the section.
          const anchor = document.getElementById(hashTarget.id);
          if (!anchor) return;
          const offset = nav ? nav.offsetHeight + (parseFloat(getComputedStyle(nav).top) || 0) : 0;
          window.scrollTo({ top: Math.max(0, anchor.getBoundingClientRect().top + window.scrollY - offset), behavior: "instant" });
        };
        requestAnimationFrame(scrollToHash);
        // The description and the full specification table sit above the target now, and photos or a second render
        // can still change their height: for the first seconds every layout change brings the target back, unless
        // the visitor scrolled.
        let userScrolled = false;
        const markScroll = () => { userScrolled = true; };
        ["wheel", "touchmove", "keydown"].forEach(type => addEventListener(type, markScroll, { once: true, passive: true }));
        if ("ResizeObserver" in window) {
          const watcher = new ResizeObserver(() => { if (!userScrolled) requestAnimationFrame(scrollToHash); });
          watcher.observe(document.body);
          setTimeout(() => watcher.disconnect(), 3000);
        }
        if (document.readyState !== "complete") addEventListener("load", () => { if (!userScrolled) scrollToHash(); }, { once: true });
      }

      const purchase = document.querySelector("[data-pdp-purchase]");
      const mobileBuybar = document.querySelector("[data-pdp-mobile-buybar]");
      if (purchase && mobileBuybar && "IntersectionObserver" in window) {
        let purchaseVisible = true;
        const syncMobileBuybar = () => mobileBuybar.classList.toggle("is-visible", mobileModules.matches && !purchaseVisible && window.scrollY > 80);
        new IntersectionObserver(([entry]) => { purchaseVisible = entry.isIntersecting; syncMobileBuybar(); }, { threshold: .08 }).observe(purchase);
        addEventListener("scroll", syncMobileBuybar, { passive: true });
        mobileModules.addEventListener?.("change", syncMobileBuybar);
      }
    }
  }

  initialize();
})();
