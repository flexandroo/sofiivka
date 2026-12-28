-- Buderus, 28 Dec 2026. Keep the eleven previously approved controller
-- IDs. Replace both category-wide permissions with reviewed items only.
do $buderus$
declare
  groups_json constant jsonb := $list$[
    ["heating-sensors-modules",[
      "buderus-0005991376","buderus-0067900475","buderus-7736602069","buderus-7736602088",
      "buderus-7738111003","buderus-8718598828","buderus-8718598831","buderus-8735100809",
      "buderus-8738810224","buderus-8718590073"
    ]],
    ["branded-heating-accessories",[
      "buderus-0003868354","buderus-0083013628","buderus-0083013632","buderus-8718542449",
      "buderus-0007115120","buderus-007079414","buderus-82000900","buderus-8718584072",
      "buderus-roznimne-ziednannia","buderus-7739300331","buderus-7738344954","buderus-7738344968",
      "buderus-7719000763","buderus-8718584556","buderus-7736701876","buderus-7736701912"
    ]],
    ["heat-accumulators",[
      "buderus-7735500777","buderus-7735500778","buderus-7735501580","buderus-7735501699"
    ]],
    ["hot-water-tanks",[
      "buderus-7736502250","buderus-7736502251","buderus-7736502263","buderus-7736502279",
      "buderus-8718541311","buderus-logalux-su300-5","buderus-logalux-su160-5","buderus-8718543093",
      "buderus-8732925019"
    ]],
    ["pressure-tanks",[
      "buderus-0080432044","buderus-0080432076","buderus-7738344603","buderus-7747202341",
      "buderus-7747202343"
    ]],
    ["flue-systems",[
      "buderus-7738112560","buderus-7738112500","buderus-7738112501","buderus-7738112574",
      "buderus-7738112576","buderus-7738112616","buderus-7738112636","buderus-7738112646",
      "buderus-7738112647","buderus-7738112660","buderus-7738112679","buderus-7738112680",
      "buderus-7738112681","buderus-7738112684","buderus-7738112714","buderus-7738112722",
      "buderus-7738112728","buderus-7738113075","buderus-7738113108","buderus-7738113109",
      "buderus-7738113110","buderus-7738113211","buderus-fc-c60-500","buderus-7738112717",
      "buderus-fc-ce80-45","buderus-fc-ce80-87","buderus-fc-s80-1000","buderus-fc-s80-2000",
      "buderus-fc-s80-500","buderus-fc-se80-45","buderus-fc-se80-87","buderus-fc-set110-b53",
      "buderus-fc-set60-c33x","buderus-7738112697","buderus-7738113095","buderus-7738113099",
      "buderus-7738113100","buderus-7738113106","buderus-7738113142","buderus-7738113201",
      "buderus-7738113205","buderus-7738113208","buderus-7738113223","buderus-7747215365",
      "buderus-fc-s200-500"
    ]],
    ["heating-valves",[
      "buderus-0085103220","buderus-7735600273"
    ]],
    ["gas-boilers",[
      "buderus-7736603045","buderus-7736606317","buderus-7736902963","buderus-7736902865",
      "buderus-7736902867","buderus-7736902869","buderus-7736902871","buderus-7736902874",
      "buderus-7736902876","buderus-7736902878","buderus-7736702392","buderus-7736702393",
      "buderus-7736702394","buderus-7736702395","buderus-7736702396","buderus-7736702397",
      "buderus-1722402001","buderus-1722402002","buderus-1722402003","buderus-1722402005",
      "buderus-1722402006","buderus-1722402007","buderus-1722402008","buderus-1722402009",
      "buderus-1722402010","buderus-1722402011","buderus-1722402012"
    ]],
    ["solar-thermal",[
      "buderus-3301701001","buderus-3301701002","buderus-2201701001","buderus-7735600050",
      "buderus-7736614796","buderus-7736614798","buderus-7736614799","buderus-7736614801",
      "buderus-7736614802","buderus-7736614805","buderus-8718531031","buderus-8718531032",
      "buderus-8718532816","buderus-8718532817","buderus-logasol-skt-1-0","buderus-8718532900",
      "buderus-8718532903"
    ]],
    ["boiler-hydraulic-nodes",[
      "buderus-0005354210","buderus-0005584552","buderus-0005584586","buderus-0063012350",
      "buderus-0063013548"
    ]],
    ["pump-groups",[
      "buderus-7736601159","buderus-8718599200","buderus-8718599201","buderus-8732949361",
      "buderus-8732949362","buderus-8732949363","buderus-8732949364","buderus-8732949365",
      "buderus-8732949366","buderus-8732949367","buderus-8732949368","buderus-7736701867",
      "buderus-7736702215","buderus-7736702216","buderus-7736702217"
    ]],
    ["distribution-manifolds",[
      "buderus-8718599377","buderus-8718599382"
    ]],
    ["hydraulic-separators",[
      "buderus-8718599386"
    ]]
  ]$list$;
  bootstrap text := pg_get_functiondef('public._catalog_bootstrap_v2()'::regprocedure);
  marker text := substring(bootstrap from $pattern$'storefrontScope', '([^']+)'$pattern$);
  scope jsonb := marker::jsonb;
  visibility text := pg_get_functiondef('public._storefront_visible(text,text)'::regprocedure);
  reviewed text := pg_get_functiondef('public._reviewed_1c_item(text,text,text)'::regprocedure);
  predicate text := rtrim(split_part(pg_get_viewdef('public._storefront_cards'::regclass, false), ' WHERE ', 2), ';');
  category_rule constant text := $rule$when 'buderus' then category_id in ('boiler-hydraulic-nodes','branded-heating-accessories','distribution-manifolds','flue-systems','heating-sensors-modules','heating-valves','hydraulic-separators','pressure-tanks','pump-groups','gas-boilers','heat-accumulators','heat-pumps','hot-water-tanks','solar-thermal')$rule$;
  boiler_rule constant text := $rule$WHEN 'buderus'::text THEN (category_id = ANY (ARRAY['gas-boilers'::text, 'heat-accumulators'::text, 'heat-pumps'::text, 'hot-water-tanks'::text, 'solar-thermal'::text]))$rule$;
  parts_rule constant text := $rule$(category_id = ANY (ARRAY['boiler-hydraulic-nodes'::text, 'branded-heating-accessories'::text, 'distribution-manifolds'::text, 'flue-systems'::text, 'heating-sensors-modules'::text, 'heating-valves'::text, 'hydraulic-separators'::text, 'pressure-tanks'::text, 'pump-groups'::text])) OR $rule$;
  next_brand constant text := $part$or (brand_id='hunter'$part$;
  scope_index integer;
  ids jsonb;
  item_filter text;
begin
  select ord - 1 into strict scope_index from jsonb_array_elements(scope->2) with ordinality g(item,ord)
    where item->>0 = 'buderus';
  if jsonb_array_length(scope->0) <> 152 or jsonb_array_length(scope->2->scope_index->1) <> 14
    or (select count(*) from jsonb_array_elements_text(scope->0) where value like 'buderus-%') <> 11
    or cardinality(string_to_array(bootstrap, marker)) <> 2
    or cardinality(string_to_array(visibility, category_rule)) <> 2
    or cardinality(string_to_array(predicate, boiler_rule)) <> 2
    or cardinality(string_to_array(predicate, parts_rule)) <> 2
    or cardinality(string_to_array(reviewed, next_brand)) <> 2
    or position('_reviewed_1c_item' in predicate) = 0 then
    raise exception 'Unexpected pre-Buderus storefront policy';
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
  if jsonb_array_length(scope->0) <> 310
    or (select count(distinct value) from jsonb_array_elements_text(scope->0) where value like 'buderus-%') <> 169 then
    raise exception 'Missing or duplicate Buderus identifiers';
  end if;
  execute replace(bootstrap, marker, scope::text);
  execute replace(visibility, category_rule, '');
  -- Both checkout and the public view call this function.
  execute replace(reviewed, next_brand, format('or (brand_id=''buderus'' and (%s)) %s',item_filter,next_brand));

  -- The read model also inlined the two category permissions in its view.
  predicate := replace(replace(predicate, boiler_rule, ''), parts_rule, '');
  execute format($view$
    create or replace view public._storefront_cards with (security_invoker = true) as
    select * from public.catalog_product_cards where %s
  $view$, predicate);
  predicate := rtrim(split_part(pg_get_viewdef('public._storefront_cards'::regclass, false), ' WHERE ', 2), ';');
  execute $ddl$
    create index catalog_cards_buderus_review_idx on public.catalog_product_cards (
      snapshot_version,
      (case when price_status = 'known' and amount is not null and inventory_status = 'in_stock' then 0
            when price_status = 'known' and amount is not null then 1 else 2 end),
      sort_order, legacy_id
    ) include (brand_id, category_id, amount, price_status, inventory_status)
    where $ddl$ || predicate;
  drop index public.catalog_cards_storefront_page_idx;
  alter index public.catalog_cards_buderus_review_idx rename to catalog_cards_storefront_page_idx;
end;
$buderus$;
