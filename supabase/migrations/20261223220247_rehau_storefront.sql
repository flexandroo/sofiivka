-- Narrow the public selection without changing publication, prices or admin data.
-- Only the assembled units are hidden. The RAUTHERM Unit series also contains
-- individual balancing valves and the "Колекторний вузол" prefix includes spares.
create function public._rehau_assembly(title text)
returns boolean language sql immutable parallel safe set search_path = '' as $$
  select coalesce(title ~* '^Колекторний вузол (REHAU RAUTHERM Unit |.*[ву] зборі)', false)
$$;
revoke all on function public._rehau_assembly(text) from public, anon, authenticated;

do $migration$
declare
  visibility text := pg_get_functiondef('public._storefront_visible(text,text)'::regprocedure);
  bootstrap text := pg_get_functiondef('public._catalog_bootstrap_v2()'::regprocedure);
  checkout text := pg_get_functiondef('public.crm_submit_order(jsonb)'::regprocedure);
  checkout_scope constant text := 'where public._storefront_visible(b.stable_id, c.stable_id)';
  search_rpc text := pg_get_functiondef('public._catalog_search_v4(text,integer,integer,integer,integer)'::regprocedure);
  series_group constant text := 'group by series_matches.stable_id, series_matches.name, series_matches.brand_name, series_matches.score';
  predicate text;
  category text;
  sql_name text;
  json_name text;
begin
  -- Each leaf occurs once in the private allowlist and once in its public
  -- bootstrap marker. Keep the other release scopes and their order intact.
  foreach category in array array[
    'air-conditioners', 'misting-systems', 'ventilation-components', 'ventilation-ducts',
    'geothermal-systems', 'smart-sensors', 'smart-shutters', 'smart-climate',
    'smart-lighting', 'smart-relays', 'smart-home-hubs'
  ] loop
    sql_name := quote_literal(category);
    json_name := to_json(category)::text;
    if cardinality(string_to_array(visibility, sql_name)) <> 2
       or cardinality(string_to_array(bootstrap, json_name)) <> 2 then
      raise exception 'Unexpected release scope for %', category;
    end if;
    visibility := replace(replace(visibility, sql_name || ',', ''), ',' || sql_name, '');
    bootstrap := replace(replace(bootstrap, json_name || ',', ''), ',' || json_name, '');
    if position(sql_name in visibility) > 0 or position(json_name in bootstrap) > 0 then
      raise exception 'Unexpected singleton scope for %', category;
    end if;
  end loop;
  execute visibility;
  execute bootstrap;

  -- As in the initial release, inline the brand/category test so counts and
  -- facets only need to inspect card JSON for REHAU distribution manifolds.
  select regexp_replace(prosrc, '^\s*select\s+', '', 'i') into predicate
  from pg_proc where oid = 'public._storefront_visible(text,text)'::regprocedure;
  if predicate is null or predicate not like 'case brand_id%else false end%' then
    raise exception 'Unexpected storefront visibility rule';
  end if;
  execute 'create or replace view public._storefront_cards with (security_invoker = true) as
    select * from public.catalog_product_cards where ' || predicate || $view$
    and case when brand_id = 'rehau' and category_id = 'distribution-manifolds'
      then not public._rehau_assembly(card ->> 'title') else true end
  $view$;

  if position(checkout_scope in checkout) = 0 then raise exception 'Missing checkout scope'; end if;
  execute replace(checkout, checkout_scope, checkout_scope || $filter$
    and not (b.stable_id = 'rehau' and c.stable_id = 'distribution-manifolds'
      and public._rehau_assembly(product.title))$filter$);

  -- The search suggestion list includes series independently of the product
  -- hits. Do not suggest RAUGEO or other series with no remaining public items.
  if position(series_group in search_rpc) = 0 then raise exception 'Missing series selection'; end if;
  execute replace(search_rpc, series_group, series_group || ' having count(card.legacy_id) > 0');
end;
$migration$;

-- Preserve all diameters, including fractional and non-standard sizes.
-- Missing or non-numeric diameters sort after known sizes within the pipe group.
create function public._catalog_rehau_rank(category_id text, attrs jsonb, title text default null)
returns numeric[] language sql immutable parallel safe set search_path = '' as $$
  select array[
    case category_id
      when 'water-heating-pipes' then 1
      when 'pipe-fittings' then 2
      when 'heating-fittings' then 2
      when 'distribution-manifolds' then case when title ~* 'HKV|RAUTHERM|підлог' then 5 else 3 end
      when 'underfloor-heating' then 4
      when 'manifold-cabinets' then 6
      when 'district-heating-pipes' then 7
      when 'district-heating-components' then 8
      else 9
    end,
    case when category_id = 'water-heating-pipes' and attrs ->> 'pipeDiameterMm' ~ '^[0-9]+([.][0-9]+)?$'
      then (attrs ->> 'pipeDiameterMm')::numeric end
  ]
$$;
revoke all on function public._catalog_rehau_rank(text, jsonb, text) from public, anon, authenticated;
