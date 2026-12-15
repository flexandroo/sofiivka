-- Telegram CRM bot v1: two-way order/lead workflow, staff linking and payment method.
-- Supabase stays the source of truth. Telegram only invokes the same guarded CRM actions and
-- keeps message ids so every recipient card can be edited after a change from Telegram or admin.

alter type public.crm_lead_status add value if not exists 'cancelled' before 'spam';

alter table public.crm_orders
  add column if not exists payment_method text not null default 'after_confirmation';
alter table public.crm_orders drop constraint if exists crm_orders_payment_method_check;
alter table public.crm_orders add constraint crm_orders_payment_method_check check (payment_method in (
  'after_confirmation', 'cash_on_pickup', 'cash_on_delivery', 'bank_transfer', 'online'
));

create table public.crm_telegram_accounts (
  staff_id uuid primary key references public.admin_profiles (user_id) on delete cascade,
  telegram_user_id bigint not null unique,
  telegram_chat_id bigint not null,
  telegram_username text check (telegram_username is null or char_length(telegram_username) <= 64),
  telegram_first_name text not null default '' check (char_length(telegram_first_name) <= 128),
  active boolean not null default true,
  linked_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.crm_telegram_link_codes (
  staff_id uuid primary key references public.admin_profiles (user_id) on delete cascade,
  code text not null unique check (code ~ '^[A-Z0-9]{10}$'),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table public.crm_telegram_message_links (
  id bigint generated always as identity primary key,
  entity_type text not null check (entity_type in ('order', 'lead')),
  entity_number bigint not null,
  chat_id bigint not null,
  message_id bigint not null,
  message_thread_id bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (entity_type, entity_number, chat_id)
);

create table public.crm_telegram_updates (
  update_id bigint primary key,
  kind text not null default '',
  status text not null default 'processing' check (status in ('processing', 'processed', 'error')),
  error text not null default '' check (char_length(error) <= 500),
  created_at timestamptz not null default now(),
  processed_at timestamptz
);

create index crm_telegram_accounts_user_idx on public.crm_telegram_accounts (telegram_user_id) where active;
create index crm_telegram_message_entity_idx on public.crm_telegram_message_links (entity_type, entity_number);
create index crm_telegram_updates_created_idx on public.crm_telegram_updates (created_at desc);

create trigger crm_telegram_accounts_updated_at before update on public.crm_telegram_accounts
  for each row execute function public.set_updated_at();
create trigger crm_telegram_message_links_updated_at before update on public.crm_telegram_message_links
  for each row execute function public.set_updated_at();

alter table public.crm_telegram_accounts enable row level security;
alter table public.crm_telegram_link_codes enable row level security;
alter table public.crm_telegram_message_links enable row level security;
alter table public.crm_telegram_updates enable row level security;

revoke all on table public.crm_telegram_accounts, public.crm_telegram_link_codes,
  public.crm_telegram_message_links, public.crm_telegram_updates
from public, anon, authenticated;
revoke all on sequence public.crm_telegram_message_links_id_seq from public, anon, authenticated;
grant select, insert, update, delete on table public.crm_telegram_accounts, public.crm_telegram_link_codes,
  public.crm_telegram_message_links, public.crm_telegram_updates to service_role;
grant usage, select on sequence public.crm_telegram_message_links_id_seq to service_role;

-- ---------------------------------------------------------------------------
-- Staff self-service connection. Link codes are short-lived and usable once.
-- ---------------------------------------------------------------------------
create or replace function public.admin_telegram_connection()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  account public.crm_telegram_accounts%rowtype;
  pending public.crm_telegram_link_codes%rowtype;
begin
  perform public._crm_require_staff();
  select * into account from public.crm_telegram_accounts where staff_id = auth.uid() and active;
  select * into pending from public.crm_telegram_link_codes
    where staff_id = auth.uid() and expires_at > now();
  return jsonb_build_object(
    'linked', account.staff_id is not null,
    'username', account.telegram_username,
    'firstName', account.telegram_first_name,
    'linkedAt', account.linked_at,
    'lastSeenAt', account.last_seen_at,
    'pendingExpiresAt', pending.expires_at
  );
end;
$$;

create or replace function public.admin_telegram_create_link_code()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  link_code text;
  expiry timestamptz := now() + interval '15 minutes';
begin
  perform public._crm_require_staff();
  link_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
  insert into public.crm_telegram_link_codes (staff_id, code, expires_at)
  values (auth.uid(), link_code, expiry)
  on conflict (staff_id) do update set code = excluded.code, expires_at = excluded.expires_at, created_at = now();
  return jsonb_build_object('code', link_code, 'expiresAt', expiry);
end;
$$;

create or replace function public.admin_telegram_disconnect()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform public._crm_require_staff();
  delete from public.crm_telegram_link_codes where staff_id = auth.uid();
  delete from public.crm_telegram_accounts where staff_id = auth.uid();
  return jsonb_build_object('disconnected', true);
end;
$$;

-- Called only by the bot with the service role after /start CODE.
create or replace function public.telegram_link_staff(
  link_code text,
  telegram_user_id bigint,
  telegram_chat_id bigint,
  telegram_username text default null,
  telegram_first_name text default ''
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  target public.crm_telegram_link_codes%rowtype;
  profile public.admin_profiles%rowtype;
begin
  if telegram_user_id is null or telegram_chat_id is null then
    raise exception using errcode = '22023', message = 'Некоректний Telegram користувач.';
  end if;
  select * into target from public.crm_telegram_link_codes
  where code = upper(btrim(coalesce(link_code, ''))) and expires_at > now()
  for update;
  if not found then
    raise exception using errcode = '22023', message = 'Код недійсний або вже минув. Створіть новий код в адмінці.';
  end if;
  select * into profile from public.admin_profiles
  where user_id = target.staff_id and active and role in ('owner', 'admin', 'manager');
  if not found then
    raise exception using errcode = '42501', message = 'Профіль менеджера неактивний.';
  end if;

  delete from public.crm_telegram_accounts
  where crm_telegram_accounts.telegram_user_id = telegram_link_staff.telegram_user_id
    and staff_id <> target.staff_id;
  insert into public.crm_telegram_accounts (
    staff_id, telegram_user_id, telegram_chat_id, telegram_username, telegram_first_name,
    active, linked_at, last_seen_at
  ) values (
    target.staff_id, telegram_user_id, telegram_chat_id,
    nullif(left(btrim(coalesce(telegram_username, '')), 64), ''),
    left(btrim(coalesce(telegram_first_name, '')), 128), true, now(), now()
  )
  on conflict (staff_id) do update set
    telegram_user_id = excluded.telegram_user_id,
    telegram_chat_id = excluded.telegram_chat_id,
    telegram_username = excluded.telegram_username,
    telegram_first_name = excluded.telegram_first_name,
    active = true,
    linked_at = now(),
    last_seen_at = now();
  delete from public.crm_telegram_link_codes where staff_id = target.staff_id;
  return jsonb_build_object('linked', true, 'staffId', profile.user_id, 'name', profile.name, 'role', profile.role);
end;
$$;

-- ---------------------------------------------------------------------------
-- Bot read model and guarded actions.
-- ---------------------------------------------------------------------------
create or replace function public.telegram_crm_summary(entity_type text, entity_number bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  crm_order public.crm_orders%rowtype;
  lead public.crm_leads%rowtype;
begin
  if entity_type = 'order' then
    select * into crm_order from public.crm_orders where number = entity_number;
    if not found then return null; end if;
    return jsonb_build_object(
      'entityType', 'order', 'number', crm_order.number, 'status', crm_order.status,
      'contactName', crm_order.contact_name, 'contactPhone', crm_order.contact_phone,
      'contactEmail', crm_order.contact_email, 'deliveryMethod', crm_order.delivery_method,
      'deliveryCity', crm_order.delivery_city, 'deliveryPoint', crm_order.delivery_point,
      'paymentMethod', crm_order.payment_method, 'customerComment', crm_order.customer_comment,
      'managerComment', crm_order.manager_comment, 'itemsCount', crm_order.items_count,
      'itemsTotal', crm_order.items_total, 'discountAmount', crm_order.discount_amount,
      'hasUnpricedItems', crm_order.has_unpriced_items, 'currency', crm_order.currency,
      'assignedTo', crm_order.assigned_to, 'assignedName', public._crm_staff_name(crm_order.assigned_to),
      'createdAt', crm_order.created_at, 'updatedAt', crm_order.updated_at,
      'items', coalesce((select jsonb_agg(jsonb_build_object(
        'sku', item.sku, 'title', item.title, 'brand', item.brand_name,
        'quantity', item.quantity, 'saleUnit', item.sale_unit, 'unitAmount', item.unit_amount,
        'lineTotal', item.line_total, 'priceStatus', item.price_status
      ) order by item.position) from public.crm_order_items item
        where item.order_id = crm_order.internal_id), '[]'::jsonb)
    );
  elsif entity_type = 'lead' then
    select * into lead from public.crm_leads where number = entity_number;
    if not found then return null; end if;
    return jsonb_build_object(
      'entityType', 'lead', 'number', lead.number, 'type', lead.type, 'status', lead.status,
      'contactName', lead.contact_name, 'contactPhone', lead.contact_phone,
      'contactEmail', lead.contact_email, 'company', lead.company, 'subject', lead.subject,
      'message', lead.message, 'specLines', lead.spec_lines, 'pageUrl', lead.page_url,
      'managerComment', lead.manager_comment, 'assignedTo', lead.assigned_to,
      'assignedName', public._crm_staff_name(lead.assigned_to),
      'createdAt', lead.created_at, 'updatedAt', lead.updated_at
    );
  end if;
  raise exception using errcode = '22023', message = 'Невідомий тип CRM запису.';
end;
$$;

create or replace function public.telegram_crm_action(
  telegram_user_id bigint,
  entity_type text,
  entity_number bigint,
  action_name text,
  action_value text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  actor record;
  crm_order public.crm_orders%rowtype;
  lead public.crm_leads%rowtype;
  next_order_status public.crm_order_status;
  next_lead_status public.crm_lead_status;
  clean_note text;
  changes jsonb := jsonb_build_object('source', 'telegram');
  assignee_name text;
begin
  select profile.user_id, profile.name, profile.role into actor
  from public.crm_telegram_accounts account
  join public.admin_profiles profile on profile.user_id = account.staff_id
  where account.telegram_user_id = telegram_crm_action.telegram_user_id
    and account.active and profile.active and profile.role in ('owner', 'admin', 'manager');
  if not found then
    raise exception using errcode = '42501', message = 'Спочатку прив’яжіть Telegram в особистому кабінеті адмінки.';
  end if;
  update public.crm_telegram_accounts set last_seen_at = now()
  where crm_telegram_accounts.telegram_user_id = telegram_crm_action.telegram_user_id;

  if entity_type = 'order' then
    select * into crm_order from public.crm_orders where number = entity_number for update;
    if not found then raise exception using errcode = 'P0002', message = 'Замовлення не знайдено.'; end if;

    if action_name = 'claim' then
      if crm_order.assigned_to is not null and crm_order.assigned_to <> actor.user_id then
        assignee_name := public._crm_staff_name(crm_order.assigned_to);
        raise exception using errcode = '40001', message = 'Замовлення вже взяв у роботу: ' || coalesce(assignee_name, 'інший менеджер') || '.';
      end if;
      if crm_order.assigned_to is null then
        update public.crm_orders set assigned_to = actor.user_id where internal_id = crm_order.internal_id;
        changes := changes || jsonb_build_object('assignedTo', jsonb_build_object('from', null, 'to', actor.user_id));
        insert into public.crm_activity (customer_id, order_id, actor_id, kind, body, data)
        values (crm_order.customer_id, crm_order.internal_id, actor.user_id, 'update', 'Менеджер взяв замовлення в роботу', changes);
      end if;
    elsif action_name = 'status' then
      if crm_order.assigned_to is distinct from actor.user_id and actor.role not in ('owner', 'admin') then
        raise exception using errcode = '42501', message = 'Спочатку візьміть замовлення в роботу.';
      end if;
      begin next_order_status := action_value::public.crm_order_status;
      exception when others then raise exception using errcode = '22023', message = 'Невідомий статус.'; end;
      if next_order_status = crm_order.status then return public.telegram_crm_summary('order', entity_number); end if;
      if not (
        (crm_order.status = 'new' and next_order_status in ('confirmed', 'cancelled')) or
        (crm_order.status = 'confirmed' and next_order_status in ('processing', 'cancelled')) or
        (crm_order.status = 'processing' and next_order_status in ('shipped', 'completed', 'cancelled')) or
        (crm_order.status = 'shipped' and next_order_status in ('completed', 'cancelled'))
      ) then raise exception using errcode = '22023', message = 'Цей перехід статусу недоступний.'; end if;
      update public.crm_orders set status = next_order_status where internal_id = crm_order.internal_id;
      changes := changes || jsonb_build_object('status', jsonb_build_object('from', crm_order.status, 'to', next_order_status));
      insert into public.crm_activity (customer_id, order_id, actor_id, kind, body, data)
      values (crm_order.customer_id, crm_order.internal_id, actor.user_id, 'status', 'Статус змінено через Telegram', changes);
    elsif action_name = 'note' then
      clean_note := public._crm_clean_text(action_value, 1000);
      if clean_note is null or char_length(clean_note) < 2 then raise exception using errcode = '22023', message = 'Коментар порожній.'; end if;
      insert into public.crm_activity (customer_id, order_id, actor_id, kind, body, data)
      values (crm_order.customer_id, crm_order.internal_id, actor.user_id, 'note', clean_note, changes);
    else
      raise exception using errcode = '22023', message = 'Невідома дія.';
    end if;
    perform public._crm_refresh_customer_stats(crm_order.customer_id);
    return public.telegram_crm_summary('order', entity_number);
  elsif entity_type = 'lead' then
    select * into lead from public.crm_leads where number = entity_number for update;
    if not found then raise exception using errcode = 'P0002', message = 'Заявку не знайдено.'; end if;

    if action_name = 'claim' then
      if lead.assigned_to is not null and lead.assigned_to <> actor.user_id then
        assignee_name := public._crm_staff_name(lead.assigned_to);
        raise exception using errcode = '40001', message = 'Заявку вже взяв у роботу: ' || coalesce(assignee_name, 'інший менеджер') || '.';
      end if;
      if lead.assigned_to is null then
        update public.crm_leads set assigned_to = actor.user_id,
          status = case when lead.status = 'new' then 'in_progress'::public.crm_lead_status else lead.status end
        where internal_id = lead.internal_id;
        changes := changes || jsonb_build_object('assignedTo', jsonb_build_object('from', null, 'to', actor.user_id));
        if lead.status = 'new' then
          changes := changes || jsonb_build_object('status', jsonb_build_object('from', 'new', 'to', 'in_progress'));
        end if;
        insert into public.crm_activity (customer_id, lead_id, actor_id, kind, body, data)
        values (lead.customer_id, lead.internal_id, actor.user_id, 'update', 'Менеджер взяв заявку в роботу', changes);
      end if;
    elsif action_name = 'status' then
      if lead.assigned_to is distinct from actor.user_id and actor.role not in ('owner', 'admin') then
        raise exception using errcode = '42501', message = 'Спочатку візьміть заявку в роботу.';
      end if;
      begin next_lead_status := action_value::public.crm_lead_status;
      exception when others then raise exception using errcode = '22023', message = 'Невідомий статус.'; end;
      if next_lead_status = lead.status then return public.telegram_crm_summary('lead', entity_number); end if;
      if not (
        (lead.status = 'new' and next_lead_status in ('in_progress', 'done', 'cancelled', 'spam')) or
        (lead.status = 'in_progress' and next_lead_status in ('done', 'cancelled', 'spam'))
      ) then raise exception using errcode = '22023', message = 'Цей перехід статусу недоступний.'; end if;
      update public.crm_leads set status = next_lead_status where internal_id = lead.internal_id;
      changes := changes || jsonb_build_object('status', jsonb_build_object('from', lead.status, 'to', next_lead_status));
      insert into public.crm_activity (customer_id, lead_id, actor_id, kind, body, data)
      values (lead.customer_id, lead.internal_id, actor.user_id, 'status', 'Статус змінено через Telegram', changes);
    elsif action_name = 'note' then
      clean_note := public._crm_clean_text(action_value, 1000);
      if clean_note is null or char_length(clean_note) < 2 then raise exception using errcode = '22023', message = 'Коментар порожній.'; end if;
      insert into public.crm_activity (customer_id, lead_id, actor_id, kind, body, data)
      values (lead.customer_id, lead.internal_id, actor.user_id, 'note', clean_note, changes);
    else
      raise exception using errcode = '22023', message = 'Невідома дія.';
    end if;
    perform public._crm_refresh_customer_stats(lead.customer_id);
    return public.telegram_crm_summary('lead', entity_number);
  end if;
  raise exception using errcode = '22023', message = 'Невідомий тип CRM запису.';
end;
$$;

create or replace function public.telegram_crm_queue(telegram_user_id bigint, queue_scope text default 'mine')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor_id uuid;
  rows jsonb;
begin
  select profile.user_id into actor_id
  from public.crm_telegram_accounts account
  join public.admin_profiles profile on profile.user_id = account.staff_id
  where account.telegram_user_id = telegram_crm_queue.telegram_user_id
    and account.active and profile.active and profile.role in ('owner', 'admin', 'manager');
  if actor_id is null then
    raise exception using errcode = '42501', message = 'Спочатку прив’яжіть Telegram в особистому кабінеті адмінки.';
  end if;
  if queue_scope not in ('mine', 'new') then
    raise exception using errcode = '22023', message = 'Невідома черга.';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'entityType', queue.entity_type, 'number', queue.number, 'status', queue.status,
    'contactName', queue.contact_name, 'createdAt', queue.created_at,
    'assignedName', public._crm_staff_name(queue.assigned_to)
  ) order by queue.created_at asc), '[]'::jsonb) into rows
  from (
    select 'order'::text entity_type, crm_order.number, crm_order.status::text status,
      crm_order.contact_name, crm_order.assigned_to, crm_order.created_at
    from public.crm_orders crm_order
    where (queue_scope = 'mine' and crm_order.assigned_to = actor_id and crm_order.status not in ('completed', 'cancelled'))
       or (queue_scope = 'new' and crm_order.assigned_to is null and crm_order.status = 'new')
    union all
    select 'lead'::text, lead.number, lead.status::text, lead.contact_name, lead.assigned_to, lead.created_at
    from public.crm_leads lead
    where (queue_scope = 'mine' and lead.assigned_to = actor_id and lead.status not in ('done', 'cancelled', 'spam'))
       or (queue_scope = 'new' and lead.assigned_to is null and lead.status = 'new')
    order by created_at asc
    limit 20
  ) queue;
  return rows;
end;
$$;

-- ---------------------------------------------------------------------------
-- Staff order detail/update now include the payment method.
-- ---------------------------------------------------------------------------
create or replace function public.admin_crm_get_order(order_number bigint)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  target public.crm_orders%rowtype;
  customer public.crm_customers%rowtype;
begin
  perform public._crm_require_staff();
  select * into target from public.crm_orders where number = order_number;
  if not found then return null; end if;
  select * into customer from public.crm_customers where internal_id = target.customer_id;
  return jsonb_build_object(
    'order', jsonb_build_object(
      'number', target.number, 'status', target.status, 'source', target.source,
      'contactName', target.contact_name, 'contactPhone', target.contact_phone,
      'contactEmail', target.contact_email, 'deliveryMethod', target.delivery_method,
      'deliveryCity', target.delivery_city, 'deliveryPoint', target.delivery_point,
      'paymentMethod', target.payment_method, 'customerComment', target.customer_comment,
      'managerComment', target.manager_comment, 'utm', target.utm, 'itemsCount', target.items_count,
      'itemsTotal', target.items_total, 'hasUnpricedItems', target.has_unpriced_items,
      'promoCode', target.promo_code, 'promoKind', target.promo_kind, 'promoValue', target.promo_value,
      'discountAmount', target.discount_amount, 'totalDue', target.items_total - target.discount_amount,
      'currency', target.currency, 'assignedTo', target.assigned_to,
      'assignedName', public._crm_staff_name(target.assigned_to),
      'itemsEditable', target.status not in ('completed', 'cancelled'),
      'createdAt', target.created_at, 'updatedAt', target.updated_at
    ),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
      'id', item.internal_id, 'position', item.position, 'legacyId', item.legacy_id,
      'sku', item.sku, 'title', item.title, 'brand', item.brand_name,
      'quantity', item.quantity, 'saleUnit', item.sale_unit, 'unitAmount', item.unit_amount,
      'priceStatus', item.price_status, 'priceSource', item.price_source,
      'lineTotal', item.line_total, 'custom', item.legacy_id is null,
      'productAvailable', item.product_id is not null
    ) order by item.position) from public.crm_order_items item
      where item.order_id = target.internal_id), '[]'::jsonb),
    'customer', jsonb_build_object(
      'id', customer.internal_id, 'name', customer.name, 'phone', customer.phone,
      'email', customer.email, 'company', customer.company,
      'ordersCount', customer.orders_count, 'leadsCount', customer.leads_count
    ),
    'activity', public._crm_activity_json(target.internal_id, null, null, 100),
    'staff', coalesce((select jsonb_agg(jsonb_build_object('id', profile.user_id, 'name', profile.name) order by profile.name)
      from public.admin_profiles profile where profile.active and profile.role in ('owner', 'admin', 'manager')), '[]'::jsonb)
  );
end;
$$;

create or replace function public.admin_crm_update_order(order_number bigint, patch jsonb, expected_updated_at timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  target public.crm_orders%rowtype;
  next_status public.crm_order_status;
  next_payment text;
  changes jsonb := '{}'::jsonb;
begin
  perform public._crm_require_staff();
  if jsonb_typeof(patch) <> 'object' then raise exception using errcode = '22023', message = 'Некоректні зміни.'; end if;
  select * into target from public.crm_orders where number = order_number for update;
  if not found then raise exception using errcode = 'P0002', message = 'Замовлення не знайдено.'; end if;
  if expected_updated_at is not null and target.updated_at <> expected_updated_at then
    raise exception using errcode = '40001', message = 'Замовлення вже змінив інший працівник. Оновіть сторінку.';
  end if;
  if patch ? 'status' then
    begin next_status := (patch ->> 'status')::public.crm_order_status;
    exception when others then raise exception using errcode = '22023', message = 'Невідомий статус.'; end;
    if next_status <> target.status then
      changes := changes || jsonb_build_object('status', jsonb_build_object('from', target.status, 'to', next_status));
      target.status := next_status;
    end if;
  end if;
  if patch ? 'paymentMethod' then
    next_payment := patch ->> 'paymentMethod';
    if next_payment not in ('after_confirmation', 'cash_on_pickup', 'cash_on_delivery', 'bank_transfer', 'online') then
      raise exception using errcode = '22023', message = 'Невідомий спосіб оплати.';
    end if;
    if next_payment <> target.payment_method then
      changes := changes || jsonb_build_object('paymentMethod', jsonb_build_object('from', target.payment_method, 'to', next_payment));
      target.payment_method := next_payment;
    end if;
  end if;
  if patch ? 'managerComment' then target.manager_comment := coalesce(public._crm_clean_text(patch ->> 'managerComment', 8000), ''); end if;
  if patch ? 'deliveryMethod' then
    if patch ->> 'deliveryMethod' not in ('carrier', 'pickup') then raise exception using errcode = '22023', message = 'Невідомий спосіб доставки.'; end if;
    target.delivery_method := (patch ->> 'deliveryMethod')::public.crm_delivery_method;
  end if;
  if patch ? 'deliveryCity' then target.delivery_city := public._crm_clean_text(patch ->> 'deliveryCity', 120); end if;
  if patch ? 'deliveryPoint' then target.delivery_point := public._crm_clean_text(patch ->> 'deliveryPoint', 240); end if;
  if patch ? 'assignedTo' then
    if nullif(patch ->> 'assignedTo', '') is null then target.assigned_to := null;
    elsif exists (select 1 from public.admin_profiles profile
      where profile.user_id = (patch ->> 'assignedTo')::uuid and profile.active
        and profile.role in ('owner', 'admin', 'manager')) then target.assigned_to := (patch ->> 'assignedTo')::uuid;
    else raise exception using errcode = '22023', message = 'Відповідального не знайдено.'; end if;
  end if;
  update public.crm_orders set
    status = target.status, payment_method = target.payment_method,
    manager_comment = target.manager_comment, delivery_method = target.delivery_method,
    delivery_city = target.delivery_city, delivery_point = target.delivery_point,
    assigned_to = target.assigned_to
  where internal_id = target.internal_id returning updated_at into target.updated_at;
  insert into public.crm_activity (customer_id, order_id, actor_id, kind, body, data)
  values (target.customer_id, target.internal_id, auth.uid(),
    case when changes ? 'status' then 'status' else 'update' end,
    case when changes ? 'status' then 'Статус змінено' else 'Замовлення оновлено' end, changes);
  perform public._crm_refresh_customer_stats(target.customer_id);
  return public.admin_crm_get_order(order_number);
end;
$$;

create or replace function public.admin_crm_create_order(payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  contact_name text;
  normalized_phone text;
  contact_email text;
  company text;
  delivery text;
  city text;
  delivery_point text;
  payment text;
  initial_status text;
  assignee uuid := auth.uid();
  resolved jsonb;
  customer uuid;
  new_order_id uuid;
  order_number bigint;
begin
  perform public._crm_require_staff();
  if payload is null or jsonb_typeof(payload) <> 'object' then
    raise exception using errcode = '22023', message = 'Некоректні дані замовлення.';
  end if;
  contact_name := public._crm_clean_text(payload ->> 'name', 160);
  normalized_phone := public._crm_normalize_phone(payload ->> 'phone');
  contact_email := public._crm_clean_email(payload ->> 'email');
  company := public._crm_clean_text(payload ->> 'company', 200);
  delivery := coalesce(nullif(payload ->> 'delivery', ''), 'carrier');
  city := public._crm_clean_text(payload ->> 'city', 120);
  delivery_point := public._crm_clean_text(payload ->> 'deliveryPoint', 240);
  payment := coalesce(nullif(payload ->> 'paymentMethod', ''), 'after_confirmation');
  initial_status := coalesce(nullif(payload ->> 'status', ''), 'new');
  if contact_name is null or char_length(contact_name) < 2 then raise exception using errcode = '22023', message = 'Вкажіть ім’я клієнта.'; end if;
  if normalized_phone is null then raise exception using errcode = '22023', message = 'Вкажіть коректний номер телефону.'; end if;
  if delivery not in ('carrier', 'pickup') then raise exception using errcode = '22023', message = 'Оберіть спосіб отримання.'; end if;
  if payment not in ('after_confirmation', 'cash_on_pickup', 'cash_on_delivery', 'bank_transfer', 'online') then
    raise exception using errcode = '22023', message = 'Оберіть спосіб оплати.';
  end if;
  if initial_status not in ('new', 'confirmed') then
    raise exception using errcode = '22023', message = 'Нове замовлення може мати статус «Нове» або «Підтверджено».';
  end if;
  if payload ? 'assignedTo' then
    if nullif(payload ->> 'assignedTo', '') is null then assignee := null;
    else
      begin assignee := (payload ->> 'assignedTo')::uuid; exception when others then assignee := null; end;
      if assignee is null or not exists (select 1 from public.admin_profiles profile
        where profile.user_id = assignee and profile.active and profile.role in ('owner', 'admin', 'manager')) then
        raise exception using errcode = '22023', message = 'Відповідального не знайдено.';
      end if;
    end if;
  end if;
  resolved := public._crm_resolve_order_lines(null, payload -> 'lines');
  customer := public._crm_upsert_customer(normalized_phone, contact_name, contact_email, company,
    case when delivery = 'carrier' then city else null end);
  insert into public.crm_orders (
    customer_id, status, source, contact_name, contact_phone, contact_email, delivery_method,
    delivery_city, delivery_point, payment_method, customer_comment, manager_comment, assigned_to
  ) values (
    customer, initial_status::public.crm_order_status, 'manual', contact_name, normalized_phone, contact_email,
    delivery::public.crm_delivery_method, case when delivery = 'carrier' then city else null end,
    delivery_point, payment, coalesce(public._crm_clean_text(payload ->> 'comment', 4000), ''),
    coalesce(public._crm_clean_text(payload ->> 'managerComment', 8000), ''), assignee
  ) returning internal_id, number into new_order_id, order_number;
  perform public._crm_write_order_lines(new_order_id, resolved);
  insert into public.crm_activity (customer_id, order_id, actor_id, kind, body)
  values (customer, new_order_id, auth.uid(), 'created', 'Замовлення створено вручну');
  perform public._crm_refresh_customer_stats(customer);
  return public.admin_crm_get_order(order_number);
end;
$$;

create or replace function public._customer_order_json(target_order public.crm_orders, with_contacts boolean)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'number', target_order.number,
    'createdAt', target_order.created_at,
    'updatedAt', target_order.updated_at,
    'status', target_order.status,
    'source', target_order.source,
    'deliveryMethod', target_order.delivery_method,
    'deliveryCity', target_order.delivery_city,
    'deliveryPoint', target_order.delivery_point,
    'paymentMethod', target_order.payment_method,
    'itemsCount', target_order.items_count,
    'itemsTotal', target_order.items_total,
    'hasUnpricedItems', target_order.has_unpriced_items,
    'promoCode', target_order.promo_code,
    'discountAmount', target_order.discount_amount,
    'totalDue', target_order.items_total - target_order.discount_amount,
    'currency', target_order.currency,
    'items', public._customer_order_items_json(target_order.internal_id)
  ) || case when with_contacts then jsonb_build_object(
    'contactName', target_order.contact_name,
    'contactPhone', target_order.contact_phone,
    'contactEmail', target_order.contact_email,
    'customerComment', target_order.customer_comment
  ) else '{}'::jsonb end
$$;

-- ---------------------------------------------------------------------------
-- Every CRM activity after creation asks the bot to edit linked cards.
-- pg_net remains asynchronous, so a Telegram outage never breaks a CRM write.
-- ---------------------------------------------------------------------------
alter table public.crm_notification_log drop constraint if exists crm_notification_log_kind_check;
alter table public.crm_notification_log add constraint crm_notification_log_kind_check
  check (kind in ('order', 'order_update', 'lead', 'lead_update', 'test'));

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
  email_count := coalesce(jsonb_array_length(case when jsonb_typeof(settings -> 'emails') = 'array' then settings -> 'emails' end), 0);
  select * into config from public.crm_notify_config where id = 1;
  if notify_kind in ('order', 'order_update') and coalesce((settings ->> 'notifyOrders')::boolean, true) = false then
    skip_reason := 'Сповіщення про замовлення вимкнено.';
  elsif notify_kind in ('lead', 'lead_update') and coalesce((settings ->> 'notifyLeads')::boolean, true) = false then
    skip_reason := 'Сповіщення про заявки вимкнено.';
  elsif chat_count + email_count = 0 then skip_reason := 'Немає отримувачів.';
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
    jsonb_build_object('telegramRecipients', chat_count, 'emailRecipients', email_count)) returning id into log_id;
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

create or replace function public._crm_notify_after_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  entity_number bigint;
begin
  if new.kind = 'created' then return null; end if;
  begin
    if new.order_id is not null then
      select number into entity_number from public.crm_orders where internal_id = new.order_id;
      if entity_number is not null then perform public._crm_notify_enqueue('order_update', entity_number, new.actor_id); end if;
    elsif new.lead_id is not null then
      select number into entity_number from public.crm_leads where internal_id = new.lead_id;
      if entity_number is not null then perform public._crm_notify_enqueue('lead_update', entity_number, new.actor_id); end if;
    end if;
  exception when others then
    null;
  end;
  return null;
end;
$$;

drop trigger if exists crm_activity_notify on public.crm_activity;
create trigger crm_activity_notify after insert on public.crm_activity
  for each row execute function public._crm_notify_after_activity();

revoke all on function public.admin_telegram_connection() from public, anon;
revoke all on function public.admin_telegram_create_link_code() from public, anon;
revoke all on function public.admin_telegram_disconnect() from public, anon;
grant execute on function public.admin_telegram_connection() to authenticated;
grant execute on function public.admin_telegram_create_link_code() to authenticated;
grant execute on function public.admin_telegram_disconnect() to authenticated;

revoke all on function public.telegram_link_staff(text, bigint, bigint, text, text) from public, anon, authenticated;
revoke all on function public.telegram_crm_summary(text, bigint) from public, anon, authenticated;
revoke all on function public.telegram_crm_action(bigint, text, bigint, text, text) from public, anon, authenticated;
revoke all on function public.telegram_crm_queue(bigint, text) from public, anon, authenticated;
grant execute on function public.telegram_link_staff(text, bigint, bigint, text, text) to service_role;
grant execute on function public.telegram_crm_summary(text, bigint) to service_role;
grant execute on function public.telegram_crm_action(bigint, text, bigint, text, text) to service_role;
grant execute on function public.telegram_crm_queue(bigint, text) to service_role;

revoke all on function public._crm_notify_after_activity() from public, anon, authenticated;
revoke all on function public._crm_notify_enqueue(text, bigint, uuid) from public, anon, authenticated;
