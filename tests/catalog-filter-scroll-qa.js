"use strict";

// node tests/catalog-filter-scroll-qa.js (Playwright, optional QA_CHROME). All requests stay local.
const assert = require("node:assert/strict");
const path = require("node:path");
const { chromium } = require("playwright");

// Hold each refresh until the test has checked the loading state. Clearing the selection
// brings back several groups above it, so restoring only the drawer's scrollTop is insufficient.
function scopedFixture() {
  const counts = Object.fromEntries(Array.from({ length: 8 }, (_, index) => [`option${index}`, 10 - index]));
  window.sofievkaCatalogScopedDataSource = {
    async loadFacets({ technicalFilters }) {
      if (document.querySelector("[data-filter-key]")) await new Promise(resolve => { window.resumeFacets = resolve; });
      const preceding = technicalFilters.installation ? {} : { productType: counts, purpose: counts, type: counts };
      return {
        brandCounts: counts, availabilityCounts: { in_stock: 24 }, priceBounds: { min: 1, max: 100 },
        technicalCounts: { ...preceding, installation: counts, pressureBar: counts, voltage: counts, powerKw: counts }
      };
    },
    async listProducts({ technicalFilters }) {
      if (document.querySelector("[data-filter-key]")) await new Promise(resolve => { window.resumeProducts = resolve; });
      const products = window.sofievkaCatalog.catalogProducts.slice(0, technicalFilters.installation ? 1 : 24);
      return { products, total: products.length, hasMore: false };
    }
  };
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.QA_CHROME });
  try {
    for (const width of [1366, 390]) {
      const mobile = width === 390;
      const page = await browser.newPage({ viewport: { width, height: 780 }, isMobile: mobile, hasTouch: mobile });
      await page.route("**/*", route => {
        const url = new URL(route.request().url());
        const file = url.pathname === "/catalog" ? "catalog.html" : url.pathname.slice(1);
        if (url.hostname !== "localhost" || !/^[\w-]+\.(js|css|html)$/.test(file)) return route.abort();
        return route.fulfill({ path: path.resolve(__dirname, "..", file) });
      });
      await page.addInitScript(scopedFixture);
      await page.goto("http://localhost/catalog");
      await page.locator("[data-product-card]").nth(23).waitFor();
      if (mobile) await page.locator("[data-filter-toggle]").tap();
      else await page.evaluate(() => window.scrollTo(0, 2100));
      const checkbox = page.locator('[data-filter-key="installation"]').first();
      await checkbox.evaluate(node => node.scrollIntoView({ block: "center", behavior: "instant" }));
      const initialY = (await checkbox.boundingBox()).y;
      for (const checked of [true, false]) {
        const before = await page.evaluate(() => window.scrollY);
        if (mobile) await checkbox.tap();
        else await checkbox.click();
        await page.waitForFunction(() => window.resumeProducts && window.resumeFacets);
        assert.equal(await page.evaluate(() => window.scrollY), before, `${width}: page jumped during loading`);
        await page.evaluate(() => { window.resumeProducts(); delete window.resumeProducts; });
        await page.locator("[data-catalog-products]:not([aria-busy])").waitFor();
        await page.evaluate(() => { window.resumeFacets(); delete window.resumeFacets; });
        await page.locator("[data-facet-root]:not([aria-busy])").waitFor();
        assert.equal(await checkbox.isChecked(), checked);
        assert.ok(await checkbox.evaluate(node => document.activeElement === node), `${width}: filter lost focus`);
        const y = (await checkbox.boundingBox()).y;
        assert.ok(Math.abs(y - initialY) <= 2, `${width}: filter moved from ${initialY} to ${y}`);
      }
      await page.close();
      console.log(`Filter position preserved at ${width}px`);
    }
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
