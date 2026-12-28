-- FOCUS, 28 Dec 2026. Retain the eight individual approvals (EcoNet,
-- hoppers and auger), and limit the remaining selection to 31 items.
do $focus$
declare
  groups_json constant jsonb := $list$[
    ["branded-heating-accessories",[
      "focus-komplekt-pidkliuchennia-4"
    ]],
    ["solid-fuel-boilers",[
      "focus-кпл150","focus-kpl200","focus-кпл300","focus-tverdopalyvnyi-30",
      "focus-khh150-260","focus-khh500-260","focus-khh99-260","focus-kmh200-260"
    ]],
    ["pellet-burners",[
      "focus-пг90"
    ]],
    ["pellet-boilers",[
      "focus-kpl30-17","focus-kpl30-25","focus-kpl30-50","focus-kpl50-50",
      "focus-kpl65-50","focus-kpl65-75","focus-kpl65-90","focus-kpl100-90",
      "focus-kpl100-120","focus-kpl1000ap-1000-ph1000","focus-kpl100ap-100-ph","focus-kpl100ap-100-ph90",
      "focus-kpl150-150","focus-kpl200-200","focus-kpl300-300","focus-kpl400-400-kt",
      "focus-kpl500-500-kt","focus-kpl50ap-50-ph75","focus-kpl80ap-80-ph90","focus-мпл20-пг25",
      "focus-мпл90-пг90"
    ]]
]$list$;
  bootstrap text := pg_get_functiondef('public._catalog_bootstrap_v2()'::regprocedure);
  marker text := substring(bootstrap from $pattern$'storefrontScope', '([^']+)'$pattern$);
  scope jsonb := marker::jsonb;
  visibility text := pg_get_functiondef('public._storefront_visible(text,text)'::regprocedure);
  reviewed text := pg_get_functiondef('public._reviewed_1c_item(text,text,text)'::regprocedure);
  predicate text := rtrim(split_part(pg_get_viewdef('public._storefront_cards'::regclass, false), ' WHERE ', 2), ';');
  category_rule constant text := $rule$when 'focus' then category_id in ('pellet-boilers','pellet-burners','solid-fuel-boilers','steam-generators')$rule$;
  view_rule constant text := $rule$WHEN 'focus'::text THEN (category_id = ANY (ARRAY['pellet-boilers'::text, 'pellet-burners'::text, 'solid-fuel-boilers'::text, 'steam-generators'::text]))$rule$;
  next_brand constant text := $part$or (brand_id='hunter'$part$;
  scope_index integer;
  ids jsonb;
  item_filter text;
begin
  select ord - 1 into strict scope_index from jsonb_array_elements(scope->2) with ordinality g(item,ord)
    where item->>0 = 'focus';
  if jsonb_array_length(scope->0) <> 310 or jsonb_array_length(scope->2->scope_index->1) <> 4
    or (select count(*) from jsonb_array_elements_text(scope->0) where value like 'focus-%') <> 8
    or cardinality(string_to_array(bootstrap, marker)) <> 2
    or cardinality(string_to_array(visibility, category_rule)) <> 2
    or cardinality(string_to_array(predicate, view_rule)) <> 2
    or cardinality(string_to_array(reviewed, next_brand)) <> 2
    or position('_reviewed_1c_item' in predicate) = 0 then
    raise exception 'Unexpected pre-FOCUS storefront policy';
  end if;

  with articles as (
    select g.pos, item->>0 as category, a.ord, a.id
    from jsonb_array_elements(groups_json) with ordinality g(item,pos)
    cross join lateral jsonb_array_elements_text(item->1) with ordinality a(id,ord)
  ), categories as (
    select pos, category, string_agg(quote_literal(id), ',' order by ord) as quoted
    from articles group by pos, category
  )
  select (select jsonb_agg(id order by pos,ord) from articles),
    string_agg(format('(category_id=%L and legacy_id in (%s))', category, quoted), ' or ' order by pos)
  into ids, item_filter from categories;
  scope := jsonb_set(scope #- array['2',scope_index::text], '{0}', (scope->0) || ids);
  if jsonb_array_length(scope->0) <> 341
    or (select count(distinct value) from jsonb_array_elements_text(scope->0) where value like 'focus-%') <> 39 then
    raise exception 'Missing or duplicate FOCUS identifiers';
  end if;
  execute replace(bootstrap, marker, scope::text);
  execute replace(visibility, category_rule, '');
  -- Both checkout and the public view call this function.
  execute replace(reviewed, next_brand, format('or (brand_id=''focus'' and (%s)) %s',item_filter,next_brand));

  -- The read model also inlined the category permission in its view.
  predicate := replace(predicate, view_rule, '');
  execute format($view$
    create or replace view public._storefront_cards with (security_invoker = true) as
    select * from public.catalog_product_cards where %s
  $view$, predicate);
  predicate := rtrim(split_part(pg_get_viewdef('public._storefront_cards'::regclass, false), ' WHERE ', 2), ';');
  execute $ddl$
    create index catalog_cards_focus_review_idx on public.catalog_product_cards (
      snapshot_version,
      (case when price_status = 'known' and amount is not null and inventory_status = 'in_stock' then 0
            when price_status = 'known' and amount is not null then 1 else 2 end),
      sort_order, legacy_id
    ) include (brand_id, category_id, amount, price_status, inventory_status)
    where $ddl$ || predicate;
  drop index public.catalog_cards_storefront_page_idx;
  alter index public.catalog_cards_focus_review_idx rename to catalog_cards_storefront_page_idx;
end;
$focus$;
