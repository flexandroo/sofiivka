-- Preserve category IDs and canonical URLs. Use the same release/cache updates as the taxonomy editor.
do $sections$
declare
  section public.categories%rowtype;
begin
  -- A fresh database can have no release yet. Older demo snapshots combine water and sewerage.
  if not exists (select 1 from public.categories where stable_id = 'sewerage' and parent_id is null) then
    return;
  end if;
  perform public._taxonomy_lock_release();

  for section in
    update public.categories c set
      title = change.title, short_title = change.short_title,
      sort_order = change.position, homepage_order = change.home,
      menu_description = coalesce(change.summary, c.menu_description),
      seo_title = case when c.stable_id = 'heating' then change.title || ' | ТД «Софіївка»' else c.seo_title end,
      updated_at = now()
    from (values
      ('heating', 'Опалення та котельні', 'Опалення та котельні', 10, 10, 'Котли, насоси, труби, фітинги, бойлери й автоматика'),
      ('water-supply', 'Водопостачання', 'Водопостачання', 20, 20, null),
      ('sewerage', 'Каналізація', 'Каналізація', 30, 30, null),
      ('water-treatment', 'Водопідготовка', 'Водопідготовка', 40, 40, null),
      ('irrigation', 'Полив та зрошення', 'Полив', 50, 50, null),
      ('district-heating-pipes', 'Труби для теплотрас', 'Труби для теплотрас', 186, null, null),
      ('district-heating-components', 'Комплектуючі для теплотрас', 'Комплектуючі для теплотрас', 187, null, null)
    ) change(id, title, short_title, position, home, summary)
    where c.stable_id = change.id returning c.*
  loop
    perform public._taxonomy_patch_release('categories', section.stable_id, jsonb_build_object(
      'name', section.title, 'title', section.title, 'shortTitle', section.short_title,
      'order', section.sort_order, 'homepageOrder', section.homepage_order,
      'menuDescription', section.menu_description, 'metaTitle', coalesce(section.seo_title, section.title || ' | ТД «Софіївка»')
    ) || case when section.stable_id = 'heating'
      then jsonb_build_object('seo', jsonb_build_object('title', section.seo_title, 'description', section.seo_description))
      else '{}'::jsonb end);
  end loop;

  for section in
    update public.categories set homepage_order = null, updated_at = now()
    where stable_id in ('smart-home','climate') and homepage_order is not null returning *
  loop
    perform public._taxonomy_patch_release('categories', section.stable_id, '{"homepageOrder":null}'::jsonb);
  end loop;

  -- Retain the campaign in the admin, but stop sending visitors to the retired sections.
  update public.homepage_banners set active = false, updated_at = now()
  where active and link_url ~ '^/catalog/(climate|smart-home)(/|[?#]|$)';
end;
$sections$;
