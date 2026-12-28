-- Keep the product record for existing orders and exclude ECO 4S 24 i from future imports to the storefront.
do $baxi$
declare
  retired constant text := 'baxi-eco-4s-24-i';
  entry constant text := quote_literal(retired) || ',';
  bootstrap text := pg_get_functiondef('public._catalog_bootstrap_v2()'::regprocedure);
  marker text := substring(bootstrap from $pattern$'storefrontScope', '([^']+)'$pattern$);
  scope jsonb := marker::jsonb;
  reviewed text := pg_get_functiondef('public._reviewed_1c_item(text,text,text)'::regprocedure);
begin
  if scope is null or jsonb_array_length(scope->0) <> 341
    or (select count(*) from jsonb_array_elements_text(scope->0) where value like 'baxi-%') <> 98
    or cardinality(string_to_array(bootstrap, marker)) <> 2
    or cardinality(string_to_array(reviewed, entry)) <> 2
    or not public._reviewed_1c_item('baxi', 'gas-boilers', retired)
    or position('_reviewed_1c_item' in pg_get_indexdef('public.catalog_cards_storefront_page_idx'::regclass)) = 0 then
    raise exception 'Unexpected storefront policy before retiring BAXI ECO 4S 24 i';
  end if;

  scope := jsonb_set(scope, '{0}', (scope->0) - retired);
  if jsonb_array_length(scope->0) <> 340 then
    raise exception 'Expected one BAXI ECO 4S 24 i entry in the storefront scope';
  end if;
  execute replace(bootstrap, marker, scope::text);
  execute replace(reviewed, entry, '');

  -- The view and checkout use the same function. Its immutable result is also
  -- stored in a partial index, which must be rebuilt for existing snapshots.
  reindex index public.catalog_cards_storefront_page_idx;
end;
$baxi$;
