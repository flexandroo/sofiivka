import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

export async function run(db) {
  const seed = readFileSync(new URL("../../scripts/brand-banners.sql", import.meta.url), "utf8");
  await db.exec(seed);
  await db.exec(seed);
  const before = (await db.query("select public.get_homepage_banners() as b")).rows[0].b;
  const scenes = readFileSync(new URL("../../scripts/brand-scenes.sql", import.meta.url), "utf8");
  await db.exec(scenes);
  await db.exec(scenes);
  await db.exec("set role anon");
  const { hero, promo } = (await db.query("select public.get_homepage_banners() as b")).rows[0].b;
  assert.equal(hero.length, 12);
  assert.equal(new Set(hero.map(b => b.logoAlt)).size, 12);
  assert.deepEqual(hero.map(b => [b.id, b.linkUrl, b.title]), before.hero.map(b => [b.id, b.linkUrl, b.title]));
  assert.deepEqual(promo, before.promo);
  assert.ok(hero.every(b => b.layout === "cover"));
  const updated = hero.filter(b => b.imageUrl.endsWith("-v2.webp"));
  assert.equal(updated.length, 9);
  assert.equal(new Set(updated.map(b => b.imageUrl)).size, 9);
  for (const { imageUrl, imageAlt } of updated) {
    const photo = readFileSync(new URL("../../" + imageUrl, import.meta.url));
    assert.equal(photo.toString("ascii", 8, 12), "WEBP");
    assert.ok(imageAlt && photo.length < 180_000);
  }
  assert.equal(promo.length, 2);
  await assert.rejects(db.query("select public.admin_storefront_issues('image')"), /permission denied/);
  console.log("brand-release passed");
}
