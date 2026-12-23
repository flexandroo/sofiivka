import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

export async function run(db) {
  // The dev seed still has sewerage nested in water supply. Simulate the production hierarchy.
  await db.exec(`
    update public.categories set homepage_order = null where stable_id = 'household-equipment';
    insert into public.categories (stable_id, slug, title, level)
    values ('sewerage','sewerage','Каналізація та дренаж',1)
    on conflict (stable_id) do nothing;
    insert into public.catalog_snapshot_releases
      (snapshot_version, contract_version, categories, brands, attribute_definitions, product_count, public_product_count, product_id_hash, ready)
    select 'sections', 'test', jsonb_agg(public._taxonomy_category_release_entry(c)), '[]', '{}', 0, 0, repeat('0',64), true
    from public.categories c;
    insert into public.catalog_snapshot_pointer (singleton, snapshot_version) values (true, 'sections')
      on conflict (singleton) do update set snapshot_version='sections';
    insert into public.catalog_admin_cache_revision (singleton, base_snapshot_version) values (true, 'sections')
      on conflict (singleton) do update set base_snapshot_version='sections', revision=0;
  `);
  await db.exec(await readFile(new URL("../../supabase/migrations/20261223221500_storefront_sections.sql", import.meta.url), "utf8"));
  const {rows} = await db.query("select public.get_catalog_bootstrap() as data");
  const categories = rows[0].data.categories.filter(c => c.homepageOrder != null);
  const ordered = ["heating", "water-supply", "sewerage", "water-treatment", "irrigation"];
  assert.deepEqual(categories.sort((a,b) => a.order - b.order).map(c => c.id), ordered);
  assert.deepEqual(categories.sort((a,b) => a.homepageOrder - b.homepageOrder).map(c => c.id), ordered);
  assert.deepEqual(categories.map(c => c.title), ["Опалення та котельні", "Водопостачання", "Каналізація", "Водопідготовка", "Полив та зрошення"]);
  assert.equal((await db.query("select count(*)::int as n from public.homepage_banners where active and link_url='/catalog/climate'")).rows[0].n, 0);
  console.log("Storefront section order and release checked");
}
