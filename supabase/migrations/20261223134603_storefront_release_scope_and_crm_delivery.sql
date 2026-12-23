-- Keep the launch selection separate from publication and admin editing. The marker in
-- bootstrap must match catalog/public-product-ids.mjs before the client trusts server counts.
create function public._storefront_visible(brand_id text, category_id text)
returns boolean language sql immutable parallel safe set search_path = '' as $$
  select case brand_id
    when 'ecosoft' then true
    when 'termojet' then true
    when 'altep' then category_id in ('heat-accumulators','heat-generators','pellet-boilers','solid-fuel-boilers')
    when 'baxi' then category_id in ('air-conditioners','gas-boilers','heat-pumps','hot-water-tanks','solar-thermal')
    when 'buderus' then category_id in ('gas-boilers','heat-accumulators','heat-pumps','hot-water-tanks','solar-thermal')
    when 'feniks' then category_id in ('heat-accumulators','pellet-boilers','pellet-burners','solid-fuel-boilers')
    when 'focus' then category_id in ('misting-systems','pellet-boilers','pellet-burners','solid-fuel-boilers','steam-generators')
    when 'general-fittings' then category_id in ('pipe-fittings','shutoff-valves')
    when 'grundfos' then category_id in ('dhw-circulation-pumps','drainage-pumps','pressure-boosting','sewage-lifting-units','sewage-pumps','surface-pumps','system-circulation-pumps')
    when 'hunter' then category_id in ('irrigation-spray-bodies','irrigation-spray-nozzles','irrigation-sports','irrigation-mp-nozzles','irrigation-rotors','irrigation-sensors','irrigation-control-accessories','irrigation-controllers','irrigation-remotes','irrigation-valves','irrigation-drip')
    when 'oxi' then category_id in ('pellet-burners')
    when 'rehau' then category_id in ('leak-protection','shutoff-valves','water-heating-pipes','pipe-fittings','internal-sewer-pipes','internal-sewer-fittings','drainage-pipes','external-sewer-pipes','external-sewer-fittings','stormwater-infiltration-components','inspection-chambers','ventilation-components','ventilation-ducts','heating-sensors-modules','zone-control','room-thermostats','geothermal-systems','manifold-cabinets','pump-groups','distribution-manifolds','heating-fittings','district-heating-components','underfloor-heating','district-heating-pipes')
    when 'tech' then category_id in ('uv-disinfection','heating-sensors-modules','zone-control','room-thermostats','heating-controllers','smart-sensors','smart-shutters','smart-climate','smart-lighting','smart-relays','smart-home-hubs')
    when 'tekk' then category_id in ('pump-automation','pressure-tanks','pool-pumps-filtration','pressure-boosting','surface-pumps','borehole-pumps','drainage-pumps','sewage-pumps','system-circulation-pumps')
    when 'tervix' then category_id in ('leak-protection')
    when 'tweetop' then category_id in ('water-heating-pipes','pipe-fittings')
    when 'valrom' then category_id in ('internal-sewer-pipes','internal-sewer-fittings','drainage-pipes','external-sewer-pipes','external-sewer-fittings','inspection-chambers','sewage-pumps','sewage-lifting-units','wastewater-treatment')
    when 'wilo' then category_id in ('borehole-pumps','dhw-circulation-pumps','drainage-pumps','multistage-pumps','pressure-boosting','sewage-lifting-units','sewage-pumps','surface-pumps','system-circulation-pumps')
    else false end
$$;
revoke all on function public._storefront_visible(text, text) from public, anon, authenticated;
create view public._storefront_cards with (security_invoker = true) as
  select * from public.catalog_product_cards where public._storefront_visible(brand_id, category_id);
revoke all on public._storefront_cards from public, anon, authenticated;

-- Keep existing RPC signatures, permission grants, ranking, filters and limits intact.
do $migration$
declare
  target record;
  ddl text;
begin
  for target in select oid, proname from pg_proc where pronamespace = 'public'::regnamespace and proname in (
    '_catalog_products_v2', '_catalog_facets_v2', '_catalog_facets_v3', '_catalog_search_v2',
    '_catalog_search_v3', '_catalog_search_v4', '_catalog_collection_v2', '_catalog_product_v2',
    'get_catalog_product_by_slug'
  ) loop
    ddl := pg_get_functiondef(target.oid);
    if position('public.catalog_product_cards' in ddl) = 0 then raise exception 'Unexpected RPC %', target.proname; end if;
    execute replace(ddl, 'public.catalog_product_cards', 'public._storefront_cards');
  end loop;
end;
$migration$;

create or replace function public._catalog_bootstrap_v2()
returns jsonb language sql stable security definer set search_path = '' as $$
  with recursive active_release as (
    select release.snapshot_version, release.updated_at, release.categories, release.brands, release.attribute_definitions
    from public.catalog_snapshot_pointer pointer
    join public.catalog_snapshot_releases release
      on release.snapshot_version = pointer.snapshot_version and release.ready
    where pointer.singleton
  ), category_tree as (
    select category.internal_id as ancestor_id, category.internal_id as descendant_id
    from public.categories category
    union all
    select tree.ancestor_id, child.internal_id
    from category_tree tree
    join public.categories child on child.parent_id = tree.descendant_id
  ), card_counts as materialized (
    select card.brand_id, card.category_id, count(*)::integer as n
    from active_release release
    join public._storefront_cards card using (snapshot_version)
    group by 1, 2
  ), category_counts as (
    select ancestor.stable_id, coalesce(sum(card.n), 0)::integer as product_count
    from category_tree tree
    join public.categories ancestor on ancestor.internal_id = tree.ancestor_id
    join public.categories descendant on descendant.internal_id = tree.descendant_id
    left join card_counts card on card.category_id = descendant.stable_id
    group by ancestor.stable_id
  ), brand_counts as (
    select brand_id, sum(n)::integer as product_count from card_counts group by brand_id
  ), collections as (
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', collection.stable_id,
      'slug', collection.slug,
      'title', collection.title,
      'description', collection.description,
      'type', collection.collection_type,
      'order', collection.sort_order,
      'count', (select count(*) from public.product_collection_items item
        join public.products product on product.internal_id = item.product_id and product.publication_status = 'published'
        join public._storefront_cards card on card.legacy_id = product.legacy_id
        join active_release release using (snapshot_version)
        where item.collection_id = collection.internal_id)
    ) order by collection.sort_order, collection.stable_id), '[]'::jsonb) as value
    from public.product_collections collection
    where collection.active
      and (collection.date_from is null or collection.date_from <= now())
      and (collection.date_to is null or collection.date_to >= now())
  )
  select jsonb_build_object(
    'version', release.snapshot_version,
    'updated_at', release.updated_at,
    'totalProducts', (select coalesce(sum(n), 0) from card_counts),
    'storefrontScope', '[[],["ecosoft","termojet"],[["altep",["heat-accumulators","heat-generators","pellet-boilers","solid-fuel-boilers"]],["baxi",["air-conditioners","gas-boilers","heat-pumps","hot-water-tanks","solar-thermal"]],["buderus",["gas-boilers","heat-accumulators","heat-pumps","hot-water-tanks","solar-thermal"]],["feniks",["heat-accumulators","pellet-boilers","pellet-burners","solid-fuel-boilers"]],["focus",["misting-systems","pellet-boilers","pellet-burners","solid-fuel-boilers","steam-generators"]],["general-fittings",["pipe-fittings","shutoff-valves"]],["grundfos",["dhw-circulation-pumps","drainage-pumps","pressure-boosting","sewage-lifting-units","sewage-pumps","surface-pumps","system-circulation-pumps"]],["hunter",["irrigation-spray-bodies","irrigation-spray-nozzles","irrigation-sports","irrigation-mp-nozzles","irrigation-rotors","irrigation-sensors","irrigation-control-accessories","irrigation-controllers","irrigation-remotes","irrigation-valves","irrigation-drip"]],["oxi",["pellet-burners"]],["rehau",["leak-protection","shutoff-valves","water-heating-pipes","pipe-fittings","internal-sewer-pipes","internal-sewer-fittings","drainage-pipes","external-sewer-pipes","external-sewer-fittings","stormwater-infiltration-components","inspection-chambers","ventilation-components","ventilation-ducts","heating-sensors-modules","zone-control","room-thermostats","geothermal-systems","manifold-cabinets","pump-groups","distribution-manifolds","heating-fittings","district-heating-components","underfloor-heating","district-heating-pipes"]],["tech",["uv-disinfection","heating-sensors-modules","zone-control","room-thermostats","heating-controllers","smart-sensors","smart-shutters","smart-climate","smart-lighting","smart-relays","smart-home-hubs"]],["tekk",["pump-automation","pressure-tanks","pool-pumps-filtration","pressure-boosting","surface-pumps","borehole-pumps","drainage-pumps","sewage-pumps","system-circulation-pumps"]],["tervix",["leak-protection"]],["tweetop",["water-heating-pipes","pipe-fittings"]],["valrom",["internal-sewer-pipes","internal-sewer-fittings","drainage-pipes","external-sewer-pipes","external-sewer-fittings","inspection-chambers","sewage-pumps","sewage-lifting-units","wastewater-treatment"]],["wilo",["borehole-pumps","dhw-circulation-pumps","drainage-pumps","multistage-pumps","pressure-boosting","sewage-lifting-units","sewage-pumps","surface-pumps","system-circulation-pumps"]]]]'::jsonb,
    'categories', release.categories,
    'brands', release.brands,
    'attributeDefinitions', release.attribute_definitions,
    'collections', collections.value,
    'categoryCounts', coalesce((select jsonb_object_agg(stable_id, product_count) from category_counts), '{}'::jsonb),
    'brandCounts', coalesce((select jsonb_object_agg(brand_id, product_count) from brand_counts), '{}'::jsonb)
  )
  from active_release release cross join collections
$$;

create or replace function public._catalog_snapshot_v2()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'version', release.snapshot_version,
    'products', coalesce((
      select jsonb_agg(entry.product order by entry.idx)
      from jsonb_array_elements(release.products) with ordinality as entry(product, idx)
      join public._storefront_cards card on card.snapshot_version = release.snapshot_version
        and card.legacy_id = entry.product ->> 'id'
    ), '[]'::jsonb),
    'categories', release.categories,
    'brands', release.brands,
    'attributeDefinitions', release.attribute_definitions
  )
  from public.catalog_snapshot_pointer pointer
  join public.catalog_snapshot_releases release
    on release.snapshot_version = pointer.snapshot_version
   and release.ready
  where pointer.singleton
$$;

-- Apply the same selection to stale carts. Payment is a preference, never evidence of a payment.
do $migration$
declare
  ddl text := replace(pg_get_functiondef('public.crm_submit_order(jsonb)'::regprocedure), chr(13), '');
begin
  ddl := replace(ddl, '  city text :=', $part$  payment text := coalesce(nullif(payload ->> 'paymentMethod', ''), 'after_confirmation');
  city text :=$part$);
  ddl := replace(ddl, '  requested := coalesce', $part$  if payment not in ('after_confirmation', 'bank_transfer',
      case delivery when 'carrier' then 'cash_on_delivery' else 'cash_on_pickup' end) then
    raise exception using errcode = '22023', message = 'Оберіть спосіб оплати для цього способу отримання.';
  end if;

  requested := coalesce$part$);
  ddl := replace(ddl, $part$and product.publication_status = 'published';
  if resolved_count$part$, $part$and product.publication_status = 'published'
  join public.brands b on b.internal_id = product.brand_id
  join public.categories c on c.internal_id = product.primary_category_id
  where public._storefront_visible(b.stable_id, c.stable_id);
  if resolved_count$part$);
  ddl := replace(ddl, 'contact_email, delivery_method,', 'contact_email, payment_method, delivery_method,');
  ddl := replace(ddl, 'contact_email, delivery::public.', 'contact_email, payment, delivery::public.');
  if ddl not like '%payment text :=%payment not in%_storefront_visible%payment_method%contact_email, payment, delivery::%' then
    raise exception 'Unexpected crm_submit_order definition';
  end if;
  execute ddl;
end;
$migration$;

-- Enforce both active flags and the CRM role on every private bot read.
create function public._telegram_staff()
returns table(staff_id uuid, telegram_user_id bigint, telegram_chat_id bigint, staff_role text)
language sql stable security definer set search_path = '' as $$
  select a.staff_id, a.telegram_user_id, a.telegram_chat_id, p.role::text
  from public.crm_telegram_accounts a join public.admin_profiles p on p.user_id = a.staff_id
  where a.active and p.active and p.role in ('owner','admin','manager')
    and a.telegram_chat_id = a.telegram_user_id and a.telegram_user_id > 0
$$;
revoke all on function public._telegram_staff() from public, anon, authenticated;
grant execute on function public._telegram_staff() to service_role;
alter table public.crm_telegram_pending_actions add column prompt_message_id bigint;

-- A linked owner receives alerts while no shared Telegram destination is configured.
create or replace function public._crm_notify_enqueue(notify_kind text, entity_number bigint, actor uuid default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  settings jsonb;
  config public.crm_notify_config%rowtype;
  chat_count integer;
  workspace_count integer;
  email_count integer;
  skip_reason text;
  log_id bigint;
  request_id_value bigint;
begin
  if notify_kind not in ('order', 'order_update', 'lead', 'lead_update', 'test') then
    return jsonb_build_object('status', 'skipped', 'reason', 'Невідомий тип сповіщення.');
  end if;
  select setting.value into settings from public.site_settings setting where setting.key = 'notifications';
  settings := coalesce(settings, '{}'::jsonb);
  chat_count := coalesce(jsonb_array_length(case when jsonb_typeof(settings -> 'telegramChatIds') = 'array' then settings -> 'telegramChatIds' end), 0);
  select count(*)::integer into workspace_count from public.crm_telegram_workspaces workspace where workspace.active;
  if workspace_count + chat_count = 0 then
    select count(*)::integer into chat_count from public._telegram_staff() where staff_role = 'owner';
  end if;
  email_count := coalesce(jsonb_array_length(case when jsonb_typeof(settings -> 'emails') = 'array' then settings -> 'emails' end), 0);
  select * into config from public.crm_notify_config where id = 1;
  if notify_kind in ('order', 'order_update') and coalesce((settings ->> 'notifyOrders')::boolean, true) = false then
    skip_reason := 'Сповіщення про замовлення вимкнено.';
  elsif notify_kind in ('lead', 'lead_update') and coalesce((settings ->> 'notifyLeads')::boolean, true) = false then
    skip_reason := 'Сповіщення про заявки вимкнено.';
  elsif chat_count + workspace_count + email_count = 0 then skip_reason := 'Немає отримувачів.';
  elsif config.function_url is null or config.secret is null then skip_reason := 'Відправку не налаштовано (crm_notify_config).';
  elsif not public._crm_has_pg_net() then skip_reason := 'Розширення pg_net недоступне.';
  end if;
  if skip_reason is not null then
    insert into public.crm_notification_log (kind, entity_number, status, reason, actor_id)
    values (notify_kind, entity_number, 'skipped', skip_reason, actor) returning id into log_id;
    return jsonb_build_object('id', log_id, 'status', 'skipped', 'reason', skip_reason);
  end if;
  insert into public.crm_notification_log (kind, entity_number, status, actor_id, details)
  values (notify_kind, entity_number, 'queued', actor,
    jsonb_build_object('telegramRecipients', chat_count, 'telegramWorkspaces', workspace_count, 'emailRecipients', email_count)) returning id into log_id;
  begin
    execute 'select net.http_post(url := $1, body := $2, params := ''{}''::jsonb, headers := $3, timeout_milliseconds := 8000)'
      into request_id_value using config.function_url,
      jsonb_build_object('kind', notify_kind, 'number', entity_number, 'logId', log_id),
      jsonb_build_object('Content-Type', 'application/json', 'x-crm-notify-secret', config.secret);
    update public.crm_notification_log set request_id = request_id_value, updated_at = now() where id = log_id;
  exception when others then
    update public.crm_notification_log set status = 'error', reason = left('pg_net: ' || sqlerrm, 500), updated_at = now() where id = log_id;
    return jsonb_build_object('id', log_id, 'status', 'error', 'reason', left(sqlerrm, 500));
  end;
  return jsonb_build_object('id', log_id, 'status', 'queued', 'reason', '');
end;
$$;

revoke all on function public._crm_notify_enqueue(text, bigint, uuid)
from public, anon, authenticated;

-- Keep totals and visible data quality separate. Do not expose inventory of unpublished
-- products to a storefront account. No staff/customer data is returned.
create function public.admin_storefront_health()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  metrics jsonb;
begin
  if not exists (select 1 from public.admin_profiles where user_id = auth.uid() and active
    and role in ('owner','admin','manager','content_manager')) then
    raise exception using errcode = '42501', message = 'Потрібен активний профіль працівника.';
  end if;
  select jsonb_build_object(
    'products', (select count(*) from public.products),
    'published', (select count(*) from public.products where publication_status = 'published'),
    'visible', count(*),
    'noPrice', count(*) filter (where card.amount is null or card.amount <= 0),
    'unknownInventory', count(*) filter (where card.inventory_status = 'unknown'),
    'missingImages', count(*) filter (where coalesce(jsonb_array_length(card.card -> 'images'), 0) = 0),
    'missingFilters', count(*) filter (where card.normalized_attributes = '{}'::jsonb),
    'brands', count(distinct card.brand_id),
    'version', public._admin_catalog_version()
  ) into metrics
  from public.catalog_snapshot_pointer pointer
  join public._storefront_cards card using (snapshot_version)
  where pointer.singleton;
  return metrics;
end;
$$;
revoke all on function public.admin_storefront_health() from public, anon, authenticated;
grant execute on function public.admin_storefront_health() to authenticated;
