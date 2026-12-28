-- BAXI, 28 Dec 2026. Only the accessories group and active boilers.
-- The same article check is used for listings, direct product reads and checkout.
do $baxi$
declare
  groups_json constant jsonb := $list$[
    ["gas-boilers",[
      "baxi-luna-duo-tec-e-1-24","baxi-luna-duo-tec-e-1-28","baxi-luna-duo-tec-e-24","baxi-luna-duo-tec-e-28",
      "baxi-luna-duo-tec-e-33","baxi-duo-tec-compact-e-1-24","baxi-duo-tec-compact-e-24","baxi-duo-tec-compact-e-28",
      "baxi-eco-4s-24-i","baxi-luna-classic-24","baxi-luna-classic-28","baxi-luna-classic-1-24",
      "baxi-luna-duo-tec-e-40","baxi-luna-duotec-mp-plus-1-130","baxi-luna-duotec-mp-plus-1-150","baxi-luna-duo-tec-mp-1-35",
      "baxi-luna-duo-tec-mp-1-50","baxi-luna-duo-tec-mp-1-60","baxi-luna-duo-tec-mp-1-70","baxi-luna-duo-tec-mp-1-90",
      "baxi-luna-duo-tec-mp-1-99","baxi-nuvola-duo-tec-16ga","baxi-nuvola-duo-tec-24ga"
    ]],
    ["flue-systems",[
      "baxi-710268901","baxi-710682001","baxi-710682101","baxi-71071520",
      "baxi-710715601","baxi-710716401","baxi-710716801","baxi-71403641",
      "baxi-71403661","baxi-71403671","baxi-71403731","baxi-714094610",
      "baxi-71411971","baxi-71413571","baxi-714135812","baxi-714136210",
      "baxi-770081101","baxi-khg714059513","baxi-khg714059714","baxi-khg714088711",
      "baxi-khg714101710","baxi-khg71401041","baxi-khg714018010","baxi-khg714059211",
      "baxi-khg714059410","baxi-khg714059514","baxi-khg714059611","baxi-khg714059813",
      "baxi-khg714059910","baxi-khg714061512","baxi-khg714087710","baxi-khg714088510",
      "baxi-khg714088610","baxi-khg714088710","baxi-khg714088810","baxi-khg714088910",
      "baxi-khg714089010","baxi-khg71409351","baxi-khg714093910","baxi-khg714094410",
      "baxi-khg714099710","baxi-khg7140999100","baxi-khg714100010","baxi-khg714101410",
      "baxi-khg714101510","baxi-khg714101810","baxi-khg714101910","baxi-khg714103910",
      "baxi-khg714119810","baxi-khw714096910","baxi-kug714133311","baxi-kug714133610",
      "baxi-kug714133710","baxi-kug714133810"
    ]],
    ["room-thermostats",[
      "baxi-710433601"
    ]],
    ["heating-sensors-modules",[
      "baxi-710440804","baxi-710487302","baxi-710503701","baxi-khg714062111",
      "baxi-khg714078810","baxi-khg714061911","baxi-khg714076810","baxi-khg714078013",
      "baxi-khg714078410","baxi-khg714078910","baxi-khg714079010","baxi-khw714087410"
    ]],
    ["pressure-tanks",[
      "baxi-710583802"
    ]],
    ["boiler-hydraulic-nodes",[
      "baxi-710678301","baxi-ksl714110510"
    ]],
    ["branded-heating-accessories",[
      "baxi-714125610","baxi-khg714135410"
    ]],
    ["heating-controllers",[
      "baxi-khg714078111","baxi-khg714078212"
    ]],
    ["heating-valves",[
      "baxi-khg714106610"
    ]]
  ]$list$;
  bootstrap text := pg_get_functiondef('public._catalog_bootstrap_v2()'::regprocedure);
  marker text := substring(bootstrap from $pattern$'storefrontScope', '([^']+)'$pattern$);
  scope jsonb := marker::jsonb;
  visibility text := pg_get_functiondef('public._storefront_visible(text,text)'::regprocedure);
  predicate text := rtrim(split_part(pg_get_viewdef('public._storefront_cards'::regclass, false), ' WHERE ', 2), ';');
  category_rule constant text := $rule$when 'baxi' then category_id in ('gas-boilers','heat-pumps','hot-water-tanks','solar-thermal')$rule$;
  view_rule constant text := $rule$WHEN 'baxi'::text THEN (category_id = ANY (ARRAY['gas-boilers'::text, 'heat-pumps'::text, 'hot-water-tanks'::text, 'solar-thermal'::text]))$rule$;
  ids jsonb;
  item_filter text;
begin
  if scope is null or jsonb_array_length(scope->0) <> 181
    or (select count(*) from jsonb_array_elements_text(scope->0) where value like 'baxi-%') <> 127
    or jsonb_array_length(scope->2) <> 24 or scope->2->1->>0 <> 'baxi'
    or cardinality(string_to_array(bootstrap, marker)) <> 2
    or cardinality(string_to_array(visibility, category_rule)) <> 2
    or cardinality(string_to_array(predicate, view_rule)) <> 2
    or position('_reviewed_1c_item' in predicate) = 0 then
    raise exception 'Unexpected pre-BAXI storefront policy';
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
  if jsonb_array_length(ids) <> 98 or
    (select count(distinct value) from jsonb_array_elements_text(ids) where value like 'baxi-%') <> 98 then
    raise exception 'Expected 23 boilers and 75 unique BAXI accessories';
  end if;

  -- Preserve the order of all non-BAXI entries in the browser's scope signature.
  select jsonb_set(scope #- '{2,1}', '{0}',
    jsonb_agg(value order by ord) filter (where value not like 'baxi-%' and ord < first_baxi) || ids ||
    jsonb_agg(value order by ord) filter (where value not like 'baxi-%' and ord > first_baxi))
  into scope from (
    select value, ord, min(ord) filter (where value like 'baxi-%') over () as first_baxi
    from jsonb_array_elements_text(scope->0) with ordinality s(value,ord)
  ) existing;
  if jsonb_array_length(scope->0) <> 152 or scope->0->>51 <> 'altep-pellet-burner-80'
    or scope->0->>150 <> 'hunter-606800' then
    raise exception 'Unexpected 1C group order';
  end if;
  execute replace(bootstrap, marker, scope::text);
  execute replace(visibility, category_rule, '');

  execute format($policy$
    create or replace function public._reviewed_1c_item(brand_id text, category_id text, legacy_id text)
    returns boolean language sql immutable strict parallel safe set search_path = ''
    as $body$
      select (brand_id='altep' and category_id='pellet-burners' and legacy_id in ('altep-pellet-burner-50','altep-pellet-burner-80'))
        or (brand_id='baxi' and (%s))
        or (brand_id='hunter' and category_id='irrigation-installation' and legacy_id in ('hunter-606800','hunter-458200'))
    $body$
  $policy$, item_filter);

  -- The old category grant was also inlined into the view and its partial index.
  execute format($view$
    create or replace view public._storefront_cards with (security_invoker = true) as
    select * from public.catalog_product_cards where %s
  $view$, replace(predicate, view_rule, ''));
  predicate := rtrim(split_part(pg_get_viewdef('public._storefront_cards'::regclass, false), ' WHERE ', 2), ';');
  execute $ddl$
    create index catalog_cards_baxi_idx on public.catalog_product_cards (
      snapshot_version,
      (case when price_status = 'known' and amount is not null and inventory_status = 'in_stock' then 0
            when price_status = 'known' and amount is not null then 1 else 2 end),
      sort_order, legacy_id
    ) include (brand_id, category_id, amount, price_status, inventory_status)
    where $ddl$ || predicate;
  drop index public.catalog_cards_storefront_page_idx;
  alter index public.catalog_cards_baxi_idx rename to catalog_cards_storefront_page_idx;
end;
$baxi$;
