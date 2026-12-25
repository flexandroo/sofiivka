-- Only the listed installation components are public. The former brand/category
-- allowlist and the exclusion for assembled distribution manifolds stay intact.
do $migration$
declare
  ids constant text[] := array[
    'rehau-j5beuuih0s0nb0hc2lbt7knr38',
    'rehau-oaqmbf9v2i86afofa7lh1i95d4',
    'rehau-i4bmd504ln584m13b2i79g8ii4',
    'rehau-vl8neohhjfutm49tld8b5rnb1o',
    'rehau-883g0d90vodjb7slgeqsfogsgc',
    'rehau-usp6hblmqtrfv6go2ti0kfdego',
    'rehau-rot88br009bmnn0g48d5dhb1v8',
    'rehau-t4l6qf5cpnrifv4cdtsttv8720',
    'rehau-gs7ko0g8d1f6ok8fbj7cu28s1k',
    'rehau-9ekbe7murk0rfrm7359qm08gs8',
    'rehau-09keh9i38amulhvnrd8p17pjh0',
    'rehau-7tttoc5o3bdungookq66cn0hfo',
    'rehau-rgoq96812b3n4kl7pquppo129o',
    'rehau-hi99607ht7g8e87005d90h8ggs',
    'rehau-10br5eq0do05ptil4v4c8l6t90',
    'rehau-ng8ctt88elho3ku71rl7dk364k',
    'rehau-op8rkm1ofabha720t31s353cjs',
    'rehau-irr6lsc58e26a1sdjr3ro15hes',
    'rehau-1rkou00lbll7dj54aqahjpv874',
    'rehau-mp9opvbj7bbfmf5nhk0sc0bn6g',
    'rehau-0s0lgi2p4plai7prmerpts9o2o',
    'rehau-mmj9foppdsbdts7n2tgjgm4ag4',
    'rehau-9rp4cb85tl74n86tpll32hmq98',
    'rehau-ief4pd8is4vcp75cv0t9jtdqbg'
  ];
  bootstrap text := pg_get_functiondef('public._catalog_bootstrap_v2()'::regprocedure);
  checkout text := pg_get_functiondef('public.crm_submit_order(jsonb)'::regprocedure);
  marker constant text := $marker$'storefrontScope', '[[],[$marker$;
  clause constant text := 'where public._storefront_visible(b.stable_id, c.stable_id)';
  predicate text;
begin
  if cardinality(string_to_array(bootstrap,marker))<>2
    or cardinality(string_to_array(checkout,clause))<>2 then
    raise exception 'Unexpected storefront scope or checkout function';
  end if;
  select regexp_replace(prosrc,'^\s*select\s+','','i') into predicate
  from pg_proc where oid='public._storefront_visible(text,text)'::regprocedure;
  if predicate is null or predicate not like 'case brand_id%else false end%' then
    raise exception 'Unexpected brand/category rules';
  end if;
  -- Keep checkout and product discovery on the same exact list, including
  -- brand and category guards in case an item is subsequently reassigned.
  execute format($view$
    create or replace view public._storefront_cards with (security_invoker = true) as
    select * from public.catalog_product_cards
    where (%s or (brand_id='rehau' and category_id='pipe-installation-components'
      and legacy_id=any(%L::text[])))
    and case when brand_id='rehau' and category_id='distribution-manifolds'
      then not public._rehau_assembly(card ->> 'title') else true end
  $view$,predicate,ids);
  execute replace(checkout,clause,format($scope$where (public._storefront_visible(b.stable_id, c.stable_id)
    or (b.stable_id='rehau' and c.stable_id='pipe-installation-components'
      and product.legacy_id=any(%L::text[])))$scope$,ids));
  execute replace(bootstrap,marker,replace(marker,'[]',array_to_json(ids)::text));
end;
$migration$;

-- Unit is stored on order lines independently from future catalogue changes.
-- Neither existing product prices nor order snapshots are rewritten.
alter table public.products drop constraint products_sale_unit_check,
  add constraint products_sale_unit_check check (sale_unit in ('piece','m','m2'));
alter table public.crm_order_items drop constraint crm_order_items_sale_unit_check,
  add constraint crm_order_items_sale_unit_check check (sale_unit in ('piece','m','m2'));
