-- Extend the existing per-item selection. Neither brand-wide nor category-wide
-- access changes. The same triples guard listing, detail and order creation.
do $selection$
declare
  bootstrap text := pg_get_functiondef('public._catalog_bootstrap_v2()'::regprocedure);
  checkout text := pg_get_functiondef('public.crm_submit_order(jsonb)'::regprocedure);
  clause constant text := 'public._storefront_visible(b.stable_id, c.stable_id)';
  predicate text := rtrim(split_part(pg_get_viewdef('public._storefront_cards'::regclass, false), ' WHERE ', 2), ';');
  marker text := substring(bootstrap from $pattern$'storefrontScope', '\[(\[[^]]*\])$pattern$);
  additional text[];
  triples text;
  merged text;
begin
  if marker is null or cardinality(string_to_array(bootstrap, marker)) <> 2
    or cardinality(string_to_array(checkout, clause)) <> 2
    or position('_rehau_assembly' in predicate) = 0 or position('pipe-installation-components' in predicate) = 0 then
    raise exception 'Unexpected storefront or checkout definition';
  end if;

  select array_agg(id order by ordinal),
    string_agg(format('(%L,%L,%L)', brand, category, id), ', ' order by ordinal)
  into additional, triples
  from (values
    (1, 'buderus', 'heating-controllers', 'buderus-7738110073'),
    (2, 'buderus', 'heating-controllers', 'buderus-7738110123'),
    (3, 'buderus', 'heating-controllers', 'buderus-7738110125'),
    (4, 'buderus', 'heating-controllers', 'buderus-7738110139'),
    (5, 'buderus', 'heating-controllers', 'buderus-logamatic-rc100'),
    (6, 'focus', 'pellet-hoppers-augers', 'focus-бпл0-4'),
    (7, 'focus', 'pellet-hoppers-augers', 'focus-бпл0-6'),
    (8, 'focus', 'pellet-hoppers-augers', 'focus-бпл1-0'),
    (9, 'focus', 'pellet-hoppers-augers', 'focus-бпл1-7'),
    (10, 'focus', 'pellet-hoppers-augers', 'focus-г2-бпл'),
    (11, 'focus', 'pellet-hoppers-augers', 'focus-рб'),
    (12, 'focus', 'pellet-hoppers-augers', 'focus-ш17-90'),
    (13, 'general-fittings', 'pipe-installation-components', 'general-fittings-ac0080h160000h'),
    (14, 'hunter', 'irrigation-installation', 'hunter-flex-sg'),
    (15, 'hunter', 'irrigation-installation', 'hunter-hsbe-050'),
    (16, 'hunter', 'irrigation-installation', 'hunter-hsbe-075'),
    (17, 'hunter', 'irrigation-installation', 'hunter-sj-706'),
    (18, 'hunter', 'irrigation-tools', 'hunter-172000'),
    (19, 'hunter', 'irrigation-tools', 'hunter-mptool'),
    (20, 'focus', 'heating-sensors-modules', 'focus-econet')
  ) as items(ordinal, brand, category, id);
  merged := (marker::jsonb || to_jsonb(additional))::text;
  if jsonb_array_length(merged::jsonb) > 96 or jsonb_array_length(merged::jsonb) <>
    (select count(distinct value) from jsonb_array_elements_text(merged::jsonb)) then
    raise exception 'Duplicate product or excessive public selection';
  end if;
  execute replace(bootstrap, marker, merged);
  execute replace(checkout, clause, format(
    '(%s or (b.stable_id,c.stable_id,product.legacy_id) in (%s))', clause, triples));
  execute format($view$
    create or replace view public._storefront_cards with (security_invoker = true) as
    select * from public.catalog_product_cards
    where (%s) or (brand_id,category_id,legacy_id) in (%s)
  $view$, predicate, triples);
end;
$selection$;

-- Rebuild against the complete scope, including previously opened REHAU parts.
-- Keep the existing index until its replacement is ready in this transaction.
do $paging$
declare
  predicate text := rtrim(split_part(pg_get_viewdef('public._storefront_cards'::regclass, false), ' WHERE ', 2), ';');
begin
  if position('focus-econet' in predicate) = 0 or position('_rehau_assembly' in predicate) = 0 then
    raise exception 'Unexpected visibility predicate';
  end if;
  execute $ddl$
    create index catalog_cards_storefront_reviewed_idx on public.catalog_product_cards (
      snapshot_version,
      (case when price_status = 'known' and amount is not null and inventory_status = 'in_stock' then 0
            when price_status = 'known' and amount is not null then 1 else 2 end),
      sort_order, legacy_id
    ) include (brand_id, category_id, amount, price_status, inventory_status)
    where $ddl$ || predicate;
  drop index public.catalog_cards_storefront_page_idx;
  alter index public.catalog_cards_storefront_reviewed_idx rename to catalog_cards_storefront_page_idx;
end;
$paging$;
