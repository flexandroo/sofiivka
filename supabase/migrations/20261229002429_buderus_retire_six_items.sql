-- Exclude six Buderus records from future storefront imports and checkout.
-- Existing product and order history is retained.
do $buderus$
declare
  retired constant text[] := array[
    'buderus-7738110123', 'buderus-7738110139', 'buderus-logamatic-rc100',
    'buderus-7747301952', 'buderus-roznimne-ziednannia', 'buderus-7738113208'
  ];
  bootstrap text := pg_get_functiondef('public._catalog_bootstrap_v2()'::regprocedure);
  marker text := substring(bootstrap from $pattern$'storefrontScope', '([^']+)'$pattern$);
  scope jsonb := marker::jsonb;
  reviewed text := pg_get_functiondef('public._reviewed_1c_item(text,text,text)'::regprocedure);
  checkout text := pg_get_functiondef('public.crm_submit_order(jsonb)'::regprocedure);
  predicate text := rtrim(split_part(pg_get_viewdef('public._storefront_cards'::regclass, false), ' WHERE ', 2), ';');
  item text;
  view_entry text;
  order_entry text;
begin
  if scope is null or jsonb_array_length(scope->0) <> 340 or not ((scope->0) ?& retired)
    or (select count(*) from jsonb_array_elements_text(scope->0) where value like 'buderus-%') <> 169
    or cardinality(string_to_array(bootstrap, marker)) <> 2
    or position('_reviewed_1c_item' in predicate) = 0 or position('_reviewed_1c_item' in checkout) = 0
    or not public._reviewed_1c_item('buderus', 'branded-heating-accessories', retired[5])
    or not public._reviewed_1c_item('buderus', 'flue-systems', retired[6]) then
    raise exception 'Unexpected scope for the Buderus assortment';
  end if;

  -- Four individual controller grants predate the per-item function. The first
  -- three are explicit triples and the fourth ends the separate controller list.
  foreach item in array retired[1:4] loop
    if item = retired[4] then
      order_entry := ',' || quote_literal(item);
      view_entry := ', ' || quote_literal(item) || '::text';
    else
      order_entry := format($sql$, ('buderus','heating-controllers',%L)$sql$, item);
      view_entry := format($sql$ OR ((brand_id = 'buderus'::text) AND (category_id = 'heating-controllers'::text) AND (legacy_id = %L::text))$sql$, item);
    end if;
    if cardinality(string_to_array(predicate, view_entry)) <> 2
      or cardinality(string_to_array(checkout, order_entry)) <> 2 then
      raise exception 'Unexpected controller rule for %', item;
    end if;
    predicate := replace(predicate, view_entry, '');
    checkout := replace(checkout, order_entry, '');
  end loop;

  foreach item in array retired[5:6] loop
    if cardinality(string_to_array(reviewed, quote_literal(item) || ',')) <> 2 then
      raise exception 'Unexpected accessory rule for %', item;
    end if;
    reviewed := replace(reviewed, quote_literal(item) || ',', '');
  end loop;
  scope := jsonb_set(scope, '{0}', (scope->0) - retired);
  if jsonb_array_length(scope->0) <> 334
    or (select count(*) from jsonb_array_elements_text(scope->0) where value like 'buderus-%') <> 163 then
    raise exception 'Unexpected Buderus count after exclusions';
  end if;
  execute replace(bootstrap, marker, scope::text);
  execute reviewed;
  execute checkout;
  execute format($view$
    create or replace view public._storefront_cards with (security_invoker = true) as
    select * from public.catalog_product_cards where %s
  $view$, predicate);

  -- Controller permissions also form part of the pagination index predicate.
  execute $ddl$
    create index catalog_cards_buderus_retire_idx on public.catalog_product_cards (
      snapshot_version,
      (case when price_status = 'known' and amount is not null and inventory_status = 'in_stock' then 0
            when price_status = 'known' and amount is not null then 1 else 2 end),
      sort_order, legacy_id
    ) include (brand_id, category_id, amount, price_status, inventory_status)
    where $ddl$ || predicate;
  drop index public.catalog_cards_storefront_page_idx;
  alter index public.catalog_cards_buderus_retire_idx rename to catalog_cards_storefront_page_idx;
end;
$buderus$;
