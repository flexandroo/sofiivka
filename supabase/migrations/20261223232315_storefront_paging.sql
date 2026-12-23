-- The catalogue, sitemap and Merchant feed all read the same unfiltered pages.
-- Index the public subset in its existing display order. Extract the actual
-- view predicate so later changes to the view cannot expose excluded rows.
do $index$
declare
  predicate text := rtrim(split_part(pg_get_viewdef('public._storefront_cards'::regclass, false), ' WHERE ', 2), ';');
begin
  if predicate is null or position('_rehau_assembly' in predicate) = 0 then
    raise exception 'Missing storefront visibility predicate';
  end if;
  execute $ddl$
    create index catalog_cards_storefront_page_idx on public.catalog_product_cards (
      snapshot_version,
      (case when price_status = 'known' and amount is not null and inventory_status = 'in_stock' then 0
            when price_status = 'known' and amount is not null then 1 else 2 end),
      sort_order, legacy_id
    ) include (brand_id, category_id, amount, price_status, inventory_status)
    where $ddl$ || predicate;
end;
$index$;

-- jsonb_set already propagates a missing release. Do not evaluate the full
-- bootstrap both in a null check and again when adding the admin revision.
create or replace function public.get_catalog_bootstrap()
returns jsonb language sql stable security definer set search_path = '' set statement_timeout = '8s' as $$
  select jsonb_set(public._catalog_bootstrap_v2(), '{version}', to_jsonb(public._admin_catalog_version()))
$$;

-- The general query ranks filtered results using attributes and titles. A
-- default page only needs ordered keys until its final 96 (or fewer) cards.
create or replace function public.get_catalog_products(
  scope_category text default null, scope_brand text default null,
  category_ids text[] default null, brand_ids text[] default null, availability_ids text[] default null,
  technical_filters jsonb default '{}'::jsonb, minimum_price numeric default null, maximum_price numeric default null,
  sort_mode text default 'default', page_number integer default 1, page_size integer default 24,
  product_ids text[] default null, query_text text default null
) returns jsonb language plpgsql stable security definer set search_path = '' set statement_timeout = '8s' as $$
declare
  active_version text;
  page_no integer := greatest(page_number, 1);
  per_page integer := least(greatest(page_size, 1), 96);
  total_count bigint;
  items jsonb;
begin
  if sort_mode = 'default' and coalesce(scope_category, '') in ('', 'all') and coalesce(scope_brand, '') = ''
    and coalesce(cardinality(category_ids), 0) = 0 and coalesce(cardinality(brand_ids), 0) = 0
    and coalesce(cardinality(availability_ids), 0) = 0 and coalesce(cardinality(product_ids), 0) = 0
    and coalesce(technical_filters, '{}'::jsonb) = '{}'::jsonb
    and minimum_price is null and maximum_price is null and coalesce(btrim(query_text), '') = '' then

    select r.snapshot_version into active_version
    from public.catalog_snapshot_pointer p join public.catalog_snapshot_releases r using (snapshot_version)
    where p.singleton and r.ready;
    if active_version is null then return null; end if;

    select count(*) into total_count from public._storefront_cards where snapshot_version = active_version;
    with page as materialized (
      select legacy_id, sort_order,
        case when price_status = 'known' and amount is not null and inventory_status = 'in_stock' then 0
             when price_status = 'known' and amount is not null then 1 else 2 end as priority
      from public._storefront_cards where snapshot_version = active_version
      order by priority, sort_order, legacy_id
      limit per_page offset (page_no::bigint - 1) * per_page
    )
    select jsonb_agg(c.card order by page.priority, page.sort_order, page.legacy_id) into items
    from page join public._storefront_cards c on c.snapshot_version = active_version and c.legacy_id = page.legacy_id;

    return jsonb_set(jsonb_build_object(
      'total', total_count, 'page', page_no, 'pageSize', per_page,
      'hasMore', total_count > page_no::bigint * per_page, 'products', coalesce(items, '[]'::jsonb)
    ), '{version}', to_jsonb(public._admin_catalog_version()));
  end if;

  return jsonb_set(public._catalog_products_v2(
    scope_category, scope_brand, category_ids, brand_ids, availability_ids, technical_filters,
    minimum_price, maximum_price, sort_mode, page_number, page_size, product_ids, query_text
  ), '{version}', to_jsonb(public._admin_catalog_version()));
end;
$$;
