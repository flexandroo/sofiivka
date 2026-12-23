-- Dashboard shortcuts, lists and CSV exports must count the same orders.
CREATE OR REPLACE FUNCTION public.admin_crm_filtered_orders(query_text text DEFAULT NULL::text, filter_status text DEFAULT NULL::text, page_number integer DEFAULT 1, page_size integer DEFAULT 50)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  normalized_query text := nullif(btrim(coalesce(query_text, '')), '');
  query_digits text := regexp_replace(coalesce(query_text, ''), '[^0-9]', '', 'g');
  safe_size integer := greatest(1, least(coalesce(page_size, 50), 100));
  safe_page integer := greatest(1, coalesce(page_number, 1));
  total integer;
  result_rows jsonb;
begin
  perform public._crm_require_staff();

  with filtered as (
    select crm_order.* from public.crm_orders crm_order
    where (filter_status is null or case filter_status
      when 'working' then crm_order.status in ('confirmed','processing','shipped')
      when 'today' then crm_order.created_at >= date_trunc('day', now() at time zone 'Europe/Kyiv') at time zone 'Europe/Kyiv'
      when 'completed30' then crm_order.status = 'completed' and crm_order.created_at >= now() - interval '30 days'
      else crm_order.status::text = filter_status end)
      and (normalized_query is null
        or crm_order.number::text = query_digits
        or crm_order.contact_name ilike '%' || normalized_query || '%'
        or coalesce(crm_order.contact_email, '') ilike '%' || normalized_query || '%'
        or (char_length(query_digits) >= 5 and crm_order.contact_phone like '%' || query_digits || '%'))
  )
  select (select count(*) from filtered),
    coalesce((select jsonb_agg(jsonb_build_object(
      'number', page_rows.number,
      'status', page_rows.status,
      'source', page_rows.source,
      'contactName', page_rows.contact_name,
      'contactPhone', page_rows.contact_phone,
      'deliveryMethod', page_rows.delivery_method,
      'deliveryCity', page_rows.delivery_city,
      'itemsCount', page_rows.items_count,
      'itemsTotal', page_rows.items_total,
      'discountAmount', page_rows.discount_amount,
      'promoCode', page_rows.promo_code,
      'hasUnpricedItems', page_rows.has_unpriced_items,
      'assignedTo', public._crm_staff_name(page_rows.assigned_to),
      'createdAt', page_rows.created_at,
      'updatedAt', page_rows.updated_at
    ) order by page_rows.created_at desc, page_rows.number desc)
    from (select * from filtered order by created_at desc, number desc
      offset (safe_page - 1) * safe_size limit safe_size) page_rows), '[]'::jsonb)
  into total, result_rows;

  return jsonb_build_object('total', total, 'page', safe_page, 'pageSize', safe_size, 'orders', result_rows);
end;
$function$;
revoke all on function public.admin_crm_filtered_orders(text,text,integer,integer) from public, anon;
grant execute on function public.admin_crm_filtered_orders(text,text,integer,integer) to authenticated;

-- Keep the typed endpoint for existing clients.
create or replace function public.admin_crm_list_orders(
  query_text text default null, filter_status public.crm_order_status default null,
  page_number integer default 1, page_size integer default 50
)
returns jsonb language sql stable security definer set search_path = '' as $$
  select public.admin_crm_filtered_orders(query_text, filter_status::text, page_number, page_size)
$$;

CREATE OR REPLACE FUNCTION public.admin_crm_export_filtered_orders(query_text text DEFAULT NULL::text, filter_status text DEFAULT NULL::text, page_number integer DEFAULT 1, page_size integer DEFAULT 500)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET statement_timeout TO '15s'
AS $function$
declare
  normalized_query text := nullif(btrim(coalesce(query_text, '')), '');
  query_digits text := regexp_replace(coalesce(query_text, ''), '[^0-9]', '', 'g');
  safe_size integer := greatest(1, least(coalesce(page_size, 500), 1000));
  safe_page integer := greatest(1, coalesce(page_number, 1));
  total integer;
  result_rows jsonb;
begin
  perform public._crm_require_staff();

  with filtered as (
    select crm_order.* from public.crm_orders crm_order
    where (filter_status is null or case filter_status
      when 'working' then crm_order.status in ('confirmed','processing','shipped')
      when 'today' then crm_order.created_at >= date_trunc('day', now() at time zone 'Europe/Kyiv') at time zone 'Europe/Kyiv'
      when 'completed30' then crm_order.status = 'completed' and crm_order.created_at >= now() - interval '30 days'
      else crm_order.status::text = filter_status end)
      and (normalized_query is null
        or crm_order.number::text = query_digits
        or crm_order.contact_name ilike '%' || normalized_query || '%'
        or coalesce(crm_order.contact_email, '') ilike '%' || normalized_query || '%'
        or (char_length(query_digits) >= 5 and crm_order.contact_phone like '%' || query_digits || '%'))
  )
  select (select count(*) from filtered),
    coalesce((select jsonb_agg(jsonb_build_object(
      'number', page_rows.number,
      'createdAt', page_rows.created_at,
      'status', page_rows.status,
      'source', page_rows.source, 'utm', page_rows.utm,
      'contactName', page_rows.contact_name,
      'contactPhone', page_rows.contact_phone,
      'contactEmail', page_rows.contact_email,
      'deliveryMethod', page_rows.delivery_method,
      'deliveryCity', page_rows.delivery_city,
      'deliveryPoint', page_rows.delivery_point,
      'itemsCount', page_rows.items_count,
      'itemsTotal', page_rows.items_total,
      'discountAmount', page_rows.discount_amount,
      'promoCode', page_rows.promo_code,
      'hasUnpricedItems', page_rows.has_unpriced_items,
      'currency', page_rows.currency,
      'assignedTo', public._crm_staff_name(page_rows.assigned_to),
      'customerComment', page_rows.customer_comment,
      'managerComment', page_rows.manager_comment,
      'items', coalesce((select jsonb_agg(jsonb_build_object(
          'sku', item.sku, 'title', item.title, 'quantity', item.quantity, 'saleUnit', item.sale_unit,
          'unitAmount', item.unit_amount, 'lineTotal', item.line_total) order by item.position)
        from public.crm_order_items item where item.order_id = page_rows.internal_id), '[]'::jsonb)
    ) order by page_rows.created_at desc, page_rows.number desc)
    from (select * from filtered order by created_at desc, number desc
      offset (safe_page - 1) * safe_size limit safe_size) page_rows), '[]'::jsonb)
  into total, result_rows;

  return jsonb_build_object('total', total, 'page', safe_page, 'pageSize', safe_size, 'rows', result_rows);
end;
$function$;
revoke all on function public.admin_crm_export_filtered_orders(text,text,integer,integer) from public, anon;
grant execute on function public.admin_crm_export_filtered_orders(text,text,integer,integer) to authenticated;

create or replace function public.admin_crm_export_orders(
  query_text text default null, filter_status public.crm_order_status default null,
  page_number integer default 1, page_size integer default 500
)
returns jsonb language sql stable security definer set search_path = '' as $$
  select public.admin_crm_export_filtered_orders(query_text, filter_status::text, page_number, page_size)
$$;

-- The owner/admin status panel reports configured destinations, never private chat IDs.
do $migration$
declare
  ddl text := pg_get_functiondef('public.admin_notifications_status()'::regprocedure);
begin
  if position('''configured'', config.function_url' in ddl) = 0 then raise exception 'Unknown notification status'; end if;
  execute replace(ddl, '''configured'', config.function_url', $status$'telegramGroups', (select count(*) from public.crm_telegram_workspaces where active),
    'telegramOwners', (select count(*) from public._telegram_staff() where staff_role='owner'),
    'manualChats', coalesce((select jsonb_array_length(value->'telegramChatIds') from public.site_settings where key='notifications'),0),
    'emailCount', coalesce((select jsonb_array_length(value->'emails') from public.site_settings where key='notifications'),0),
    'configured', config.function_url$status$);
end;
$migration$;
