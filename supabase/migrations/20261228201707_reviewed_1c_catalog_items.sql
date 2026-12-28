-- The public list may exceed one RPC page. Keep the new permissions scoped
-- to the exact brand/category/article triples, including in checkout.
do $reviewed$
declare
  groups_json constant jsonb := $list$[
    ["altep","pellet-burners",["altep-pellet-burner-50","altep-pellet-burner-80"]],
    ["baxi","flue-systems",["baxi-710268901","baxi-710682001","baxi-710682101","baxi-71071520","baxi-710715601","baxi-710716401","baxi-710716801","baxi-71403641","baxi-71403661","baxi-71403671","baxi-71403731","baxi-714094610","baxi-71411971","baxi-71413571","baxi-714135812","baxi-714136210","baxi-770081101","baxi-khg714059714","baxi-khg714088711","baxi-khg714101710","baxi-khg71401041","baxi-khg714018010","baxi-khg714059211","baxi-khg714059410","baxi-khg714059514","baxi-khg714059813","baxi-khg714059910","baxi-khg714061512","baxi-khg714088510","baxi-khg714088610","baxi-khg714088810","baxi-khg714088910","baxi-khg714089010","baxi-khg71409351","baxi-khg714093910","baxi-khg714094410","baxi-khg714099710","baxi-khg714100010","baxi-khg714101410","baxi-khg714101510","baxi-khg714101810","baxi-khg714101910","baxi-khg714103910","baxi-khg714119810","baxi-khw714096910","baxi-kug714133311","baxi-kug714133810","baxi-jlg18120","baxi-ck01-71-mt7-00-02","baxi-se-00-15-s","baxi-se-00-21-s","baxi-se-00-22-s","baxi-71-mt7-00-05"]],
    ["baxi","room-thermostats",["baxi-710433601"]],
    ["baxi","heating-sensors-modules",["baxi-710440804","baxi-710487302","baxi-710503701","baxi-khg714062111","baxi-khg714078810","baxi-khg714061911","baxi-khg714076810","baxi-khg714078013","baxi-khg714078410","baxi-khg714078910","baxi-khg714079010","baxi-khw714087410","baxi-4300200051","baxi-5663770","baxi-60553","baxi-710046200","baxi-8434260","baxi-8434820","baxi-8435500"]],
    ["baxi","pressure-tanks",["baxi-710583802","baxi-5671070"]],
    ["baxi","boiler-hydraulic-nodes",["baxi-710678301","baxi-ksl714110510"]],
    ["baxi","branded-heating-accessories",["baxi-714125610","baxi-khg714135410","baxi-10706","baxi-10707","baxi-10755","baxi-11100000039","baxi-11100000102","baxi-31004100","baxi-4300200088","baxi-446133398","baxi-4500100029","baxi-4500100030","baxi-4500300007","baxi-5112510","baxi-5203930","baxi-5403130","baxi-5405320","baxi-5405330","baxi-5405960","baxi-5409580","baxi-5653610","baxi-5657840","baxi-5676960","baxi-5670730","baxi-5691540","baxi-5702460","baxi-606930","baxi-609570","baxi-616160","baxi-616170","baxi-618470","baxi-710045500","baxi-710046300","baxi-710046600","baxi-710047100","baxi-710048300","baxi-710048500","baxi-766208100","baxi-8419060","baxi-8422570","baxi-8620300","baxi-8630390","baxi-9950760","baxi-9950600"]],
    ["baxi","heating-controllers",["baxi-khg714078111","baxi-khg714078212"]],
    ["baxi","heating-valves",["baxi-khg714106610","baxi-710047300"]],
    ["baxi","boiler-fans",["baxi-4300100019","baxi-5663810"]],
    ["hunter","irrigation-installation",["hunter-606800","hunter-458200"]]
  ]$list$;
  bootstrap text := pg_get_functiondef('public._catalog_bootstrap_v2()'::regprocedure);
  checkout text := pg_get_functiondef('public.crm_submit_order(jsonb)'::regprocedure);
  clause constant text := 'public._storefront_visible(b.stable_id, c.stable_id)';
  predicate text := rtrim(split_part(pg_get_viewdef('public._storefront_cards'::regclass, false), ' WHERE ', 2), ';');
  marker text := substring(bootstrap from $pattern$'storefrontScope', '([^']+)'$pattern$);
  scope jsonb := marker::jsonb;
  additions jsonb;
  listing_filter text;
begin
  if scope is null or jsonb_array_length(scope->0) <> 50
    or cardinality(string_to_array(bootstrap, marker)) <> 2
    or cardinality(string_to_array(checkout, clause)) <> 2
    or position('buderus-7747301952' in predicate) = 0
    or position('_rehau_assembly' in predicate) = 0 then
    raise exception 'Unexpected visibility policy before 1C import';
  end if;
  with articles as (
    select g.ord, a.pos, g.item->>0 as brand, g.item->>1 as category, a.id
    from jsonb_array_elements(groups_json) with ordinality g(item,ord)
    cross join lateral jsonb_array_elements_text(g.item->2) with ordinality a(id,pos)
  ), parts as (
    select ord, brand, category, string_agg(quote_literal(id), ',' order by pos) ids
    from articles group by ord, brand, category
  )
  select (select jsonb_agg(id order by ord,pos) from articles),
    string_agg(format('(brand_id=%L and category_id=%L and legacy_id in (%s))',brand,category,ids),' or ' order by ord)
  into additions,listing_filter from parts;
  scope := jsonb_set(scope, '{0}', (scope->0) || additions);
  if jsonb_array_length(scope->0) <> 181 or
    (select count(distinct value) from jsonb_array_elements_text(scope->0)) <> 181 then
    raise exception 'Duplicate or missing 1C identifiers';
  end if;
  execute replace(bootstrap, marker, scope::text);
  -- Keep the item list out of pg_index. A large literal predicate can exceed
  -- PostgreSQL's per-row limit even on a small catalogue.
  execute format($policy$
    create function public._reviewed_1c_item(brand_id text, category_id text, legacy_id text)
    returns boolean language sql immutable strict parallel safe set search_path = ''
    as %L
  $policy$, 'select ' || listing_filter);
  revoke all on function public._reviewed_1c_item(text,text,text) from public,anon,authenticated;
  grant execute on function public._reviewed_1c_item(text,text,text) to service_role;
  execute replace(checkout, clause, format(
    '(%s or public._reviewed_1c_item(b.stable_id,c.stable_id,product.legacy_id))',clause));
  execute format($view$
    create or replace view public._storefront_cards with (security_invoker = true) as
    select * from public.catalog_product_cards where (%s) or public._reviewed_1c_item(brand_id,category_id,legacy_id)
  $view$,predicate);

  -- Keep the partial index aligned with the exact storefront predicate.
  predicate := rtrim(split_part(pg_get_viewdef('public._storefront_cards'::regclass, false), ' WHERE ', 2), ';');
  execute $ddl$
    create index catalog_cards_reviewed_1c_idx on public.catalog_product_cards (
      snapshot_version,
      (case when price_status = 'known' and amount is not null and inventory_status = 'in_stock' then 0
            when price_status = 'known' and amount is not null then 1 else 2 end),
      sort_order, legacy_id
    ) include (brand_id, category_id, amount, price_status, inventory_status)
    where $ddl$ || predicate;
  drop index public.catalog_cards_storefront_page_idx;
  alter index public.catalog_cards_reviewed_1c_idx rename to catalog_cards_storefront_page_idx;
end;
$reviewed$;
