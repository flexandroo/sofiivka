-- Allow only the reviewed pipe, fitting, tool and valve categories. Existing
-- individual product exceptions and other brand policies remain in force.
do $plumbing$
declare
  additions constant jsonb := $groups$[
    ["alfa-che",["pipe-fittings","water-heating-pipes"]],
    ["bonomi",["shutoff-valves"]],
    ["hakan-plastik",["distribution-manifolds","pipe-fittings","pipe-installation-components","shutoff-valves","water-heating-pipes"]],
    ["htk-technology",["pipe-fittings"]],
    ["profactor",["mechanical-treatment","pipe-fittings","shutoff-valves"]],
    ["raftec",["distribution-manifolds","heating-valves","mainline-filters-housings","mechanical-treatment","shutoff-valves"]],
    ["rifeng",["pipe-fittings","pipe-installation-tools","water-heating-pipes"]],
    ["sanha",["pipe-fittings"]]
  ]$groups$;
  bootstrap text := pg_get_functiondef('public._catalog_bootstrap_v2()'::regprocedure);
  visibility text := pg_get_functiondef('public._storefront_visible(text,text)'::regprocedure);
  predicate text := rtrim(split_part(pg_get_viewdef('public._storefront_cards'::regclass, false), ' WHERE ', 2), ';');
  marker text := substring(bootstrap from $pattern$'storefrontScope', '([^']+)'$pattern$);
  scope jsonb := marker::jsonb;
  valrom_index int;
  cases text;
  brands text;
begin
  select ord-1 into strict valrom_index
  from jsonb_array_elements(scope->2) with ordinality g(item,ord)
  where g.item->>0 = 'valrom';
  if jsonb_array_length(scope->0) <> 181 or jsonb_array_length(scope->2) <> 16
    or cardinality(string_to_array(bootstrap, marker)) <> 2
    or cardinality(string_to_array(visibility, 'else false end')) <> 2
    or cardinality(string_to_array(visibility, 'when ''valrom'' then category_id in (')) <> 2
    or position('_reviewed_1c_item' in predicate) = 0 then
    raise exception 'Unexpected storefront policy before pipe and valve import';
  end if;

  scope := jsonb_set(scope, array['2',valrom_index::text,'1'],
    (scope->2->valrom_index->1) || '["pipe-fittings","water-heating-pipes"]'::jsonb);
  scope := jsonb_set(scope, '{2}', (scope->2) || additions);
  if (select count(distinct item->>0) from jsonb_array_elements(scope->2) g(item)) <> 24 then
    raise exception 'Unexpected brand overlap';
  end if;
  execute replace(bootstrap, marker, scope::text);

  -- Checkout checks the category policy separately from individual articles.
  select string_agg(format('when %L then category_id in (%s)',item->>0,
    (select string_agg(quote_literal(value),',') from jsonb_array_elements_text(item->1))), E'\n    '),
    string_agg(quote_literal(item->>0),',')
  into cases, brands from jsonb_array_elements(additions) g(item);
  visibility := replace(visibility, 'when ''valrom'' then category_id in (',
    'when ''valrom'' then category_id in (''pipe-fittings'',''water-heating-pipes'',');
  execute replace(visibility, 'else false end', cases || E'\n    else false end');

  execute format($view$
    create or replace view public._storefront_cards with (security_invoker = true) as
    select * from public.catalog_product_cards where (%s)
      or (brand_id in ('valrom',%s) and public._storefront_visible(brand_id,category_id))
  $view$,predicate,brands);

  -- Keep the partial index aligned with the exact storefront predicate.
  predicate := rtrim(split_part(pg_get_viewdef('public._storefront_cards'::regclass, false), ' WHERE ', 2), ';');
  execute $ddl$
    create index catalog_cards_plumbing_1c_idx on public.catalog_product_cards (
      snapshot_version,
      (case when price_status = 'known' and amount is not null and inventory_status = 'in_stock' then 0
            when price_status = 'known' and amount is not null then 1 else 2 end),
      sort_order, legacy_id
    ) include (brand_id, category_id, amount, price_status, inventory_status)
    where $ddl$ || predicate;
  drop index public.catalog_cards_storefront_page_idx;
  alter index public.catalog_cards_plumbing_1c_idx rename to catalog_cards_storefront_page_idx;
end;
$plumbing$;
