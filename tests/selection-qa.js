"use strict";

// Run with Playwright. The form is never submitted. All resources are served locally.
const { chromium } = require("playwright");
const path = require("node:path");
const assert = require("node:assert/strict");

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.QA_CHROME });
  try {
    for (const width of [1366, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 840 }, isMobile: width < 500, hasTouch: width < 500 });
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      await page.route("**/*", route => {
        const url = new URL(route.request().url());
        let file = url.pathname.slice(1);
        if (["contact", "search"].includes(file)) file += ".html";
        if (url.hostname !== "localhost" || !/^(?:catalog\/)?[\w-]+\.(js|css|html)$/.test(file)) return route.abort();
        return route.fulfill({ path: path.resolve(__dirname, "..", file) });
      });
      await page.goto("http://localhost/search?q=Bradas");
      await page.locator(".catalog-selection a").first().waitFor({ timeout: 8000 });
      const items = await page.evaluate(() => ["Uponor Ecoflex", "ASG", "KHT", "Bradas", "кабельні муфти",
        "трос", "ПЕ труба 6 бар", "ПЕ-труба 10 бар", "Чорна труба 16 бар", "OXI", "труба ПЕ", "котел"]
        .map(query => window.sofievkaCatalogUI.selectionMatches(query).map(item => item.id)));
      assert.deepEqual(items, [["uponor"], ["asg"], ["kht"], ["bradas"], ["pump-coupling"], ["pump-cable"],
        ["pe-6"], ["pe-10"], ["pe-16"], ["oxi"], ["pe-6", "pe-10", "pe-16"], []]);
      await page.locator(".catalog-selection a").first().click();
      const form = page.locator('[data-lead-form="contact"] textarea[name="message"]');
      await form.waitFor({ timeout: 8000 });
      assert.match(await form.inputValue(), /Bradas/);
      await page.goto("http://localhost/search?q=" + encodeURIComponent("ПЕ труба"));
      await page.locator('.catalog-selection a[href*="item=pe-16"]').click({ timeout: 8000 });
      await form.waitFor({ timeout: 8000 });
      assert.match(await form.inputValue(), /ПЕ-труба.*16 бар/);
      assert.deepEqual(errors, []);
      await page.close();
      console.log(`Selection and form checked at ${width}px`);
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
