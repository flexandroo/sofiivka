-- The selection and pagination contract stay unchanged. Compute a compact sort
-- key only for the requested range, before assigning page numbers. Keep the JS
-- visibility fallback in catalog/storefront-order.mjs in sync.
CREATE OR REPLACE FUNCTION public._catalog_products_v2(scope_category text DEFAULT NULL::text, scope_brand text DEFAULT NULL::text, category_ids text[] DEFAULT NULL::text[], brand_ids text[] DEFAULT NULL::text[], availability_ids text[] DEFAULT NULL::text[], technical_filters jsonb DEFAULT '{}'::jsonb, minimum_price numeric DEFAULT NULL::numeric, maximum_price numeric DEFAULT NULL::numeric, sort_mode text DEFAULT 'default'::text, page_number integer DEFAULT 1, page_size integer DEFAULT 24, product_ids text[] DEFAULT NULL::text[], query_text text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET statement_timeout TO '8s'
AS $function$
  with recursive active_release as (
    select release.snapshot_version
    from public.catalog_snapshot_pointer pointer
    join public.catalog_snapshot_releases release
      on release.snapshot_version = pointer.snapshot_version and release.ready
    where pointer.singleton
  ), descendants as (
    select category.internal_id, category.stable_id
    from public.categories category
    where category.stable_id = scope_category
    union all
    select child.internal_id, child.stable_id
    from public.categories child join descendants parent on child.parent_id = parent.internal_id
  ), selected_filters as materialized (
    select filter.key, array(select jsonb_array_elements_text(filter.value)) selected_values
    from jsonb_each(coalesce(technical_filters, '{}'::jsonb)) filter
    where jsonb_typeof(filter.value) = 'array' and jsonb_array_length(filter.value) > 0
  ), ordering as (
    select case
      when sort_mode <> 'default' or cardinality(product_ids) > 0 then null
      when scope_brand = 'rehau' or brand_ids = array['rehau'] then 'rehau'
      when scope_category in ('heat-generation','gas-boilers','solid-fuel-boilers','pellet-boilers','pellet-burners')
        or (cardinality(category_ids) > 0 and category_ids <@ array['gas-boilers','solid-fuel-boilers','pellet-boilers','pellet-burners'])
        or scope_brand in ('altep','baxi','buderus','feniks','focus')
        or (cardinality(brand_ids) > 0 and brand_ids <@ array['altep','baxi','buderus','feniks','focus'])
        then 'boilers'
    end as kind
  ), filtered as materialized (
    select card.snapshot_version, card.legacy_id, card.sort_order, card.price_status, card.amount, card.inventory_status,
      case
        when ordering.kind = 'rehau' and card.brand_id = 'rehau'
          then public._catalog_rehau_rank(card.category_id, card.normalized_attributes,
            case when card.category_id = 'distribution-manifolds' then card.card ->> 'title' end)
        when ordering.kind = 'boilers' and card.category_id in ('gas-boilers','solid-fuel-boilers','pellet-boilers','pellet-burners')
          then array[
            case
              when card.category_id = 'pellet-burners' then 4
              when card.category_id = 'pellet-boilers' then 3
              when card.category_id = 'gas-boilers' and card.normalized_attributes->>'productType' like 'Промисловий%' then 2
              when card.category_id = 'gas-boilers' and card.normalized_attributes->>'type' like 'Традиційний%' then 0
              else 1
            end,
            case
              when jsonb_typeof(card.normalized_attributes->'heatOutputKw') = 'number'
                then (card.normalized_attributes->>'heatOutputKw')::numeric
              -- Feniks burners carry the rating only as an explicit kW suffix.
              when card.category_id = 'pellet-burners'
                then replace(substring(card.card->>'title' from '\s([0-9]+(?:[.,][0-9]+)?)\s*кВт$'), ',', '.')::numeric
            end,
            case when card.price_status = 'known' and card.amount > 0 then card.amount end
          ]
      end as storefront_rank
    from active_release release
    join public._storefront_cards card on card.snapshot_version = release.snapshot_version
    cross join ordering
    where (scope_category is null or scope_category in ('', 'all') or card.category_id in (select stable_id from descendants))
      and (scope_brand is null or scope_brand = '' or card.brand_id = scope_brand)
      and (coalesce(cardinality(product_ids), 0) = 0 or card.legacy_id = any(product_ids))
      and (coalesce(cardinality(category_ids), 0) = 0 or card.category_id = any(category_ids))
      and (coalesce(cardinality(brand_ids), 0) = 0 or card.brand_id = any(brand_ids))
      and (coalesce(cardinality(availability_ids), 0) = 0 or card.inventory_status::text = any(availability_ids))
      and ((minimum_price is null and maximum_price is null)
        or (card.price_status = 'known' and card.amount is not null
          and (minimum_price is null or card.amount >= minimum_price)
          and (maximum_price is null or card.amount <= maximum_price)))
      and (coalesce(btrim(query_text), '') = '' or card.search_text ilike '%' || btrim(query_text) || '%')
      and not exists (
        select 1 from selected_filters
        where not coalesce(public._catalog_filter_value(card.normalized_attributes, selected_filters.key)
          = any(selected_filters.selected_values), false)
      )
  ), numbered as (
    select filtered.snapshot_version, filtered.legacy_id, row_number() over (order by
      case when sort_mode = 'price-asc' then (filtered.price_status <> 'known' or filtered.amount is null)::integer end asc,
      case when sort_mode = 'price-asc' then filtered.amount end asc nulls last,
      case when sort_mode = 'price-desc' then (filtered.price_status <> 'known' or filtered.amount is null)::integer end asc,
      case when sort_mode = 'price-desc' then filtered.amount end desc nulls last,
      filtered.storefront_rank asc nulls last,
      case when sort_mode not in ('price-asc', 'price-desc') and coalesce(cardinality(product_ids), 0) = 0 then
        case
          when filtered.price_status = 'known' and filtered.amount is not null and filtered.inventory_status = 'in_stock' then 0
          when filtered.price_status = 'known' and filtered.amount is not null then 1
          else 2
        end
      end asc,
      filtered.sort_order asc, filtered.legacy_id asc
    ) as ordinal
    from filtered
  ), page as (
    select * from numbered
    where ordinal > (greatest(page_number, 1) - 1) * least(greatest(page_size, 1), 96)
      and ordinal <= greatest(page_number, 1) * least(greatest(page_size, 1), 96)
  )
  select jsonb_build_object(
    'version', release.snapshot_version,
    'total', (select count(*) from filtered),
    'page', greatest(page_number, 1),
    'pageSize', least(greatest(page_size, 1), 96),
    'hasMore', (select count(*) from filtered) > greatest(page_number, 1) * least(greatest(page_size, 1), 96),
    'products', coalesce((select jsonb_agg(card.card order by page.ordinal)
      from page join public._storefront_cards card
        on card.snapshot_version = page.snapshot_version and card.legacy_id = page.legacy_id), '[]'::jsonb)
  )
  from active_release release
$function$;
