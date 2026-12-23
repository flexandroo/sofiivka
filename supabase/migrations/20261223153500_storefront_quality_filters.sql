-- Identical selection to admin_storefront_health. Preserve the existing listing RPC
-- for the full catalogue and exports. No storefront role can use this staff query.
create or replace function public.admin_storefront_issues(
  issue text, query_text text default null, filter_category_id uuid default null, filter_brand_id uuid default null,
  filter_publication public.product_publication_status default null, filter_inventory public.product_inventory_status default null,
  filter_price public.product_price_status default null, sort_mode text default 'updated-desc',
  page_number integer default 1, page_size integer default 50
) returns jsonb language plpgsql stable security definer set search_path = '' set statement_timeout = '8s' as $$
declare result jsonb;
begin
  if not exists (select 1 from public.admin_profiles where user_id = auth.uid() and active
    and role in ('owner','admin','manager','content_manager')) then
    raise exception using errcode = '42501', message = 'Потрібен активний профіль працівника.';
  end if;
  if issue is null or issue not in ('price','stock','image','attributes','sellable','stock-no-price','priced-no-stock') then
    raise exception 'Unknown quality filter';
  end if;
  if sort_mode not in ('updated-desc','updated-asc','title-asc','title-desc','price-asc','price-desc','sku-asc') then
    raise exception 'Unsupported sort mode';
  end if;
  with recursive descendants as (
    select internal_id from public.categories where internal_id = filter_category_id
    union all select child.internal_id from public.categories child join descendants parent on child.parent_id = parent.internal_id
  ), filtered as materialized (
    select p.internal_id, p.legacy_id, p.updated_at, p.title, p.sku, p.amount
    from public.catalog_snapshot_pointer pointer
    join public._storefront_cards card using (snapshot_version)
    join public.products p on p.legacy_id = card.legacy_id
    join public.brands brand on p.brand_id = brand.internal_id
    where pointer.singleton and case issue
      when 'price' then coalesce(card.amount,0) <= 0
      when 'stock' then card.inventory_status = 'unknown'
      when 'image' then coalesce(jsonb_array_length(card.card -> 'images'),0) = 0
      when 'attributes' then card.normalized_attributes = '{}'::jsonb
      when 'sellable' then card.amount > 0 and card.inventory_status = 'in_stock'
      when 'stock-no-price' then coalesce(card.amount,0) <= 0 and card.inventory_status = 'in_stock'
      when 'priced-no-stock' then card.amount > 0 and card.inventory_status = 'unknown'
    end
    and (filter_category_id is null or p.primary_category_id in (select internal_id from descendants))
    and (filter_brand_id is null or p.brand_id = filter_brand_id)
    and (filter_publication is null or p.publication_status = filter_publication)
    and (filter_inventory is null or p.inventory_status = filter_inventory)
    and (filter_price is null or p.price_status = filter_price)
    and (coalesce(btrim(query_text),'') = '' or concat_ws(' ',p.title,p.sku,p.model,brand.name) ilike '%' || btrim(query_text) || '%')
  ), numbered as (
    select internal_id, row_number() over (order by
      case when sort_mode = 'updated-desc' then updated_at end desc,
      case when sort_mode = 'updated-asc' then updated_at end,
      case when sort_mode = 'title-asc' then lower(title) end,
      case when sort_mode = 'title-desc' then lower(title) end desc,
      case when sort_mode = 'price-asc' then amount end nulls last,
      case when sort_mode = 'price-desc' then amount end desc nulls last,
      case when sort_mode = 'sku-asc' then lower(sku) end,
      legacy_id) ordinal from filtered
  ), page as (
    select * from numbered
    where ordinal > (greatest(page_number, 1) - 1) * least(greatest(page_size, 1), 100)
      and ordinal <= greatest(page_number, 1) * least(greatest(page_size, 1), 100)
  )
  select jsonb_build_object(
    'total', (select count(*) from filtered), 'page', greatest(page_number, 1),
    'pageSize', least(greatest(page_size, 1), 100),
    'hasMore', (select count(*) from filtered) > greatest(page_number, 1) * least(greatest(page_size, 1), 100),
    'products', coalesce((select jsonb_agg(jsonb_build_object(
      'internalId', p.internal_id, 'legacyId', p.legacy_id, 'sku', p.sku,
      'title', p.title, 'model', p.model, 'imageUrl', media.url,
      'brand', jsonb_build_object('id', b.internal_id, 'stableId', b.stable_id, 'name', b.name),
      'category', jsonb_build_object('id', c.internal_id, 'stableId', c.stable_id, 'title', c.title),
      'amount', p.amount, 'oldAmount', p.old_amount, 'currency', p.currency,
      'priceStatus', p.price_status, 'inventoryStatus', p.inventory_status,
      'publicationStatus', p.publication_status, 'updatedAt', p.updated_at
    ) order by page.ordinal)
    from page join public.products p using(internal_id)
    join public.brands b on b.internal_id = p.brand_id
    join public.categories c on c.internal_id = p.primary_category_id
    left join lateral (
      select item.url from public.product_media item
      where item.product_id = p.internal_id and item.active and item.media_type = 'image'
      order by (item.role = 'primary') desc, item.sort_order, item.internal_id limit 1
    ) media on true), '[]'::jsonb)
  ) into result;
  return result;
end;
$$;
revoke all on function public.admin_storefront_issues(text,text,uuid,uuid,public.product_publication_status,public.product_inventory_status,public.product_price_status,text,integer,integer) from public, anon;
grant execute on function public.admin_storefront_issues(text,text,uuid,uuid,public.product_publication_status,public.product_inventory_status,public.product_price_status,text,integer,integer) to authenticated;
