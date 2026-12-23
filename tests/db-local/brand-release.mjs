import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

export async function run(db) {
  const seed = readFileSync(new URL("../../scripts/brand-banners.sql", import.meta.url), "utf8");
  await db.exec(seed);
  await db.exec(seed);
  await db.exec("set role anon");
  const { hero, promo } = (await db.query("select public.get_homepage_banners() as b")).rows[0].b;
  assert.equal(hero.length, 12);
  assert.equal(new Set(hero.map(b => b.logoAlt)).size, 12);
  assert.equal(promo.length, 2);
  await assert.rejects(db.query("select public.admin_storefront_issues('image')"), /permission denied/);
  console.log("brand-release passed");
}
