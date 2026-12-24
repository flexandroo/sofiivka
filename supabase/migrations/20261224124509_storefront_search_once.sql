-- Keep the response around for the null check and revision replacement.
-- Inlining a plain subquery evaluates the full storefront search twice.
create or replace function public.search_catalog(
  query_text text,
  product_limit integer default 12,
  category_limit integer default 6,
  brand_limit integer default 6,
  series_limit integer default 6
)
returns jsonb
language sql stable security definer set search_path = '' set statement_timeout = '5s'
as $$
  with response as materialized (
    select public._catalog_search_v4(query_text, product_limit, category_limit, brand_limit, series_limit) as value
  )
  select case when value is null then null
              else jsonb_set(value, '{version}', to_jsonb(public._admin_catalog_version())) end
  from response
$$;
