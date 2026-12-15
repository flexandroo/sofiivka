-- Telegram CRM forum workspace and button-first manager interface.
-- A workspace is a Telegram supergroup with Topics enabled. Orders and leads are
-- routed to separate shared topics, while private manager chats use a persistent menu.

create table public.crm_telegram_workspaces (
  chat_id bigint primary key,
  chat_title text not null default '' check (char_length(chat_title) <= 255),
  orders_topic_id bigint not null check (orders_topic_id > 0),
  leads_topic_id bigint not null check (leads_topic_id > 0),
  configured_by uuid not null references public.admin_profiles (user_id),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.crm_telegram_pending_actions (
  telegram_user_id bigint primary key references public.crm_telegram_accounts (telegram_user_id) on delete cascade,
  action text not null check (action in ('note')),
  entity_type text not null check (entity_type in ('order', 'lead')),
  entity_number bigint not null check (entity_number > 0),
  expires_at timestamptz not null default (now() + interval '15 minutes'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger crm_telegram_workspaces_updated_at before update on public.crm_telegram_workspaces
  for each row execute function public.set_updated_at();
create trigger crm_telegram_pending_actions_updated_at before update on public.crm_telegram_pending_actions
  for each row execute function public.set_updated_at();

alter table public.crm_telegram_workspaces enable row level security;
alter table public.crm_telegram_pending_actions enable row level security;

revoke all on table public.crm_telegram_workspaces, public.crm_telegram_pending_actions
from public, anon, authenticated;
grant select, insert, update, delete on table public.crm_telegram_workspaces,
  public.crm_telegram_pending_actions to service_role;

-- A card can exist in a manager's private chat and in either shared forum topic.
alter table public.crm_telegram_message_links
  alter column message_thread_id set default 0;
update public.crm_telegram_message_links set message_thread_id = 0 where message_thread_id is null;
alter table public.crm_telegram_message_links
  alter column message_thread_id set not null;
alter table public.crm_telegram_message_links
  drop constraint crm_telegram_message_links_entity_type_entity_number_chat_i_key;
alter table public.crm_telegram_message_links
  add constraint crm_telegram_message_links_entity_thread_key
  unique (entity_type, entity_number, chat_id, message_thread_id);

-- Queue navigation backs the persistent Telegram buttons. The old two-argument
-- function is replaced to avoid overload ambiguity with the default filter.
revoke all on function public.telegram_crm_queue(bigint, text) from public, anon, authenticated, service_role;
drop function public.telegram_crm_queue(bigint, text);

create function public.telegram_crm_queue(
  telegram_user_id bigint,
  queue_scope text default 'mine',
  entity_filter text default null
)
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
  if queue_scope not in ('mine', 'new', 'all') then
    raise exception using errcode = '22023', message = 'Невідома черга.';
  end if;
  if entity_filter is not null and entity_filter not in ('order', 'lead') then
    raise exception using errcode = '22023', message = 'Невідомий тип запису.';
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
    where (entity_filter is null or entity_filter = 'order') and (
      (queue_scope = 'mine' and crm_order.assigned_to = actor_id and crm_order.status not in ('completed', 'cancelled')) or
      (queue_scope = 'new' and crm_order.assigned_to is null and crm_order.status = 'new') or
      (queue_scope = 'all' and crm_order.status not in ('completed', 'cancelled'))
    )
    union all
    select 'lead'::text, lead.number, lead.status::text, lead.contact_name, lead.assigned_to, lead.created_at
    from public.crm_leads lead
    where (entity_filter is null or entity_filter = 'lead') and (
      (queue_scope = 'mine' and lead.assigned_to = actor_id and lead.status not in ('done', 'cancelled', 'spam')) or
      (queue_scope = 'new' and lead.assigned_to is null and lead.status = 'new') or
      (queue_scope = 'all' and lead.status not in ('done', 'cancelled', 'spam'))
    )
    order by created_at asc
    limit 20
  ) queue;
  return rows;
end;
$$;

revoke all on function public.telegram_crm_queue(bigint, text, text)
from public, anon, authenticated;
grant execute on function public.telegram_crm_queue(bigint, text, text) to service_role;
