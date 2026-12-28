-- The 1C file includes parts in previously empty Buderus categories. Controllers
-- remain an explicit selection because that category also contains older models.
do $buderus$
declare
  categories constant text[] := array[
    'boiler-hydraulic-nodes','branded-heating-accessories','distribution-manifolds','flue-systems',
    'heating-sensors-modules','heating-valves','hydraulic-separators','pressure-tanks','pump-groups'
  ];
  controllers constant text[] := array[
    'buderus-7736602036','buderus-7736602047','buderus-7738111127',
    'buderus-7738111128','buderus-7747011956','buderus-7747301952'
  ];
  visible text := pg_get_functiondef('public._storefront_visible(text,text)'::regprocedure);
  bootstrap text := pg_get_functiondef('public._catalog_bootstrap_v2()'::regprocedure);
  checkout text := pg_get_functiondef('public.crm_submit_order(jsonb)'::regprocedure);
  predicate text := rtrim(split_part(pg_get_viewdef('public._storefront_cards'::regclass, false), ' WHERE ', 2), ';');
  clause constant text := 'public._storefront_visible(b.stable_id, c.stable_id)';
  brand_case constant text := 'when ''buderus'' then category_id in (';
  scope_marker text := substring(bootstrap from $pattern$'storefrontScope', '([^']+)'$pattern$);
  scope jsonb := scope_marker::jsonb;
  idx int;
  cat_list text;
  id_list text;
begin
  if scope is null or cardinality(string_to_array(bootstrap, scope_marker)) <> 2
    or cardinality(string_to_array(checkout, clause)) <> 2
    or cardinality(string_to_array(visible, brand_case)) <> 2
    or position('focus-econet' in predicate) = 0 or position('_rehau_assembly' in predicate) = 0 then
    raise exception 'Unexpected storefront selection';
  end if;
  select ordinal - 1 into strict idx from jsonb_array_elements(scope->2) with ordinality a(item,ordinal)
    where item->>0='buderus';
  if scope->2->idx->1 ?| categories or scope->0 ?| controllers
    or jsonb_array_length(scope->0) + cardinality(controllers) > 96 then
    raise exception 'Overlapping or excessive Buderus selection';
  end if;
  scope := jsonb_set(scope, array['2',idx::text,'1'], (scope->2->idx->1) || to_jsonb(categories));
  scope := jsonb_set(scope, '{0}', (scope->0) || to_jsonb(controllers));
  select string_agg(quote_literal(x), ',') into cat_list from unnest(categories) x;
  select string_agg(quote_literal(x), ',') into id_list from unnest(controllers) x;

  execute replace(bootstrap, scope_marker, scope::text);
  execute replace(visible, brand_case, brand_case || cat_list || ',');
  execute replace(checkout, clause, format(
    '(%s or (b.stable_id=''buderus'' and c.stable_id=''heating-controllers'' and product.legacy_id in (%s)))',
    clause, id_list));
  -- This view inlines the category predicate to allow indexed pagination.
  execute format($view$
    create or replace view public._storefront_cards with (security_invoker = true) as
    select * from public.catalog_product_cards
      where (%s) or (brand_id='buderus' and (category_id in (%s)
        or (category_id='heating-controllers' and legacy_id in (%s))))
  $view$, predicate, cat_list, id_list);

  predicate := rtrim(split_part(pg_get_viewdef('public._storefront_cards'::regclass, false), ' WHERE ', 2), ';');
  execute $ddl$
    create index catalog_cards_buderus_scope_idx on public.catalog_product_cards (
      snapshot_version,
      (case when price_status = 'known' and amount is not null and inventory_status = 'in_stock' then 0
            when price_status = 'known' and amount is not null then 1 else 2 end),
      sort_order, legacy_id
    ) include (brand_id, category_id, amount, price_status, inventory_status)
    where $ddl$ || predicate;
  drop index public.catalog_cards_storefront_page_idx;
  alter index public.catalog_cards_buderus_scope_idx rename to catalog_cards_storefront_page_idx;
end;
$buderus$;
