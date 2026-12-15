-- Shared Telegram forum workspaces are first-class notification recipients.
-- Do not skip order/lead delivery when legacy telegramChatIds and email lists are empty.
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
