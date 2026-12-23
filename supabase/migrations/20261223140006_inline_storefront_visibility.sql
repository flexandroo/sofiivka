-- PostgreSQL cannot inline a SQL function with SET search_path. Expand its pure CASE
-- into the private view once at migration time instead of switching context per row.
-- Keep the protected function for validating the small list of checkout items.
do $migration$
declare
  predicate text;
  ddl text := pg_get_functiondef('public.crm_submit_order(jsonb)'::regprocedure);
begin
  select regexp_replace(prosrc, '^\s*select\s+', '', 'i') into predicate
  from pg_proc where oid = 'public._storefront_visible(text,text)'::regprocedure;
  if predicate is null or predicate not like 'case brand_id%else false end%' then
    raise exception 'Unexpected storefront visibility rule';
  end if;
  execute 'create or replace view public._storefront_cards with (security_invoker = true) as
    select * from public.catalog_product_cards where ' || predicate;

  -- A saved basket must respect the same sold-out state as a fresh product page.
  if position('where public._storefront_visible(b.stable_id, c.stable_id)' in ddl) = 0 then
    raise exception 'Missing checkout selection';
  end if;
  execute replace(ddl, 'where public._storefront_visible(b.stable_id, c.stable_id)',
    $part$where public._storefront_visible(b.stable_id, c.stable_id)
    and product.inventory_status::text not in ('out_of_stock', 'discontinued')$part$);
end;
$migration$;
