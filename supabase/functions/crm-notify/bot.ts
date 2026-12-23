import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  actionKeyboard, clip, type CrmSummary, type EntityType, entityUrl, html,
  LEAD_STATUS, ORDER_STATUS, renderCard, subjectText, waitLabel
} from "./render.ts";

const DEFAULT_ADMIN_BASE_URL = "https://sofievka.vercel.app";
const RESEND_ENDPOINT = "https://api.resend.com/emails";
type WebhookStatus = { ok: true; username: string; url: string; pendingUpdateCount: number };
type CardTarget = { chatId: string; topicId: number };
let webhookStatus: WebhookStatus | null = null;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}
function sameSecret(given: string, expected: string) {
  const a = new TextEncoder().encode(given);
  const b = new TextEncoder().encode(expected);
  let diff = a.length ^ b.length;
  for (let index = 0; index < Math.max(a.length, b.length); index += 1) diff |= (a[index] ?? 0) ^ (b[index] ?? 0);
  return diff === 0;
}
function baseUrl() {
  return (Deno.env.get("ADMIN_BASE_URL") || DEFAULT_ADMIN_BASE_URL).replace(/\/+$/, "");
}

async function telegramApi(token: string, method: string, payload: Record<string, unknown>) {
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload)
  });
  const body = await response.json().catch(() => ({}));
  if (body?.ok) return body.result || {};
  const description = body?.description || `HTTP ${response.status}`;
  if (method === "editMessageText" && description.includes("message is not modified")) return {};
  throw new Error(clip(description, 300));
}

async function ensureTelegramWebhook(token: string) {
  if (webhookStatus) return webhookStatus;
  const webhookSecret = Deno.env.get("TELEGRAM_WEBHOOK_SECRET") || "";
  const supabaseUrl = (Deno.env.get("SUPABASE_URL") || "").replace(/\/+$/, "");
  if (!token) throw new Error("Не задано TELEGRAM_BOT_TOKEN.");
  if (webhookSecret.length < 16) throw new Error("Не задано коректний TELEGRAM_WEBHOOK_SECRET.");
  if (!supabaseUrl) throw new Error("Не задано SUPABASE_URL.");
  const expectedUrl = `${supabaseUrl}/functions/v1/crm-notify`;
  const bot = await telegramApi(token, "getMe", {});
  await telegramApi(token, "setWebhook", {
    url: expectedUrl,
    secret_token: webhookSecret,
    allowed_updates: ["message", "callback_query", "my_chat_member"],
    drop_pending_updates: false
  });
  const info = await telegramApi(token, "getWebhookInfo", {});
  if (String(info.url || "") !== expectedUrl) throw new Error("Telegram не підтвердив адресу webhook.");
  webhookStatus = {
    ok: true,
    username: String(bot.username || ""),
    url: expectedUrl,
    pendingUpdateCount: Number(info.pending_update_count || 0)
  };
  return webhookStatus;
}

async function loadSummary(service: any, entityType: EntityType, number: number) {
  const { data, error } = await service.rpc("telegram_crm_summary", { entity_type: entityType, entity_number: number });
  if (error) throw new Error(error.message);
  if (!data) throw new Error(`${entityType === "order" ? "Замовлення" : "Заявку"} №${number} не знайдено.`);
  return data as CrmSummary;
}

async function upsertCard(service: any, token: string, chatId: string, summary: CrmSummary, topicId = 0) {
  const text = renderCard(summary, baseUrl());
  const replyMarkup = actionKeyboard(summary, baseUrl());
  const { data: existing } = await service.from("crm_telegram_message_links")
    .select("message_id").eq("entity_type", summary.entityType).eq("entity_number", summary.number)
    .eq("chat_id", chatId).eq("message_thread_id", topicId).maybeSingle();
  if (existing?.message_id) {
    await telegramApi(token, "editMessageText", {
      chat_id: chatId, message_id: existing.message_id, text, parse_mode: "HTML",
      disable_web_page_preview: true, reply_markup: replyMarkup
    });
    return { chatId, topicId, messageId: existing.message_id, edited: true };
  }
  const sent = await telegramApi(token, "sendMessage", {
    chat_id: chatId, ...(topicId > 0 ? { message_thread_id: topicId } : {}),
    text, parse_mode: "HTML", disable_web_page_preview: true, reply_markup: replyMarkup
  });
  const messageId = Number(sent.message_id);
  if (messageId) await service.from("crm_telegram_message_links").upsert({
    entity_type: summary.entityType, entity_number: summary.number, chat_id: chatId,
    message_thread_id: topicId, message_id: messageId, updated_at: new Date().toISOString()
  }, { onConflict: "entity_type,entity_number,chat_id,message_thread_id" });
  return { chatId, topicId, messageId, edited: false };
}

async function workspaceTargets(service: any, entityType?: EntityType) {
  const { data, error } = await service.from("crm_telegram_workspaces")
    .select("chat_id,orders_topic_id,leads_topic_id").eq("active", true);
  if (error) throw new Error(error.message);
  return (data || []).flatMap((row: any) => {
    if (entityType === "order") return [{ chatId: String(row.chat_id), topicId: Number(row.orders_topic_id) }];
    if (entityType === "lead") return [{ chatId: String(row.chat_id), topicId: Number(row.leads_topic_id) }];
    return [
      { chatId: String(row.chat_id), topicId: Number(row.orders_topic_id) },
      { chatId: String(row.chat_id), topicId: Number(row.leads_topic_id) }
    ];
  });
}

async function refreshCards(service: any, token: string, summary: CrmSummary, recipients: CardTarget[]) {
  const { data: linked } = await service.from("crm_telegram_message_links")
    .select("chat_id,message_thread_id").eq("entity_type", summary.entityType).eq("entity_number", summary.number);
  const shared = await workspaceTargets(service, summary.entityType);
  const accounts = await activeStaff(service);
  const privateChats = new Set(accounts.map(account => String(account.telegram_chat_id)));
  if (!shared.length && !recipients.length) {
    recipients = accounts.filter(account => account.staff_role === "owner")
      .map(account => ({ chatId: String(account.telegram_chat_id), topicId: 0 }));
  }
  const workspaceChats = new Set(shared.map(target => target.chatId));
  const targets = new Map<string, CardTarget>();
  for (const target of [
    ...recipients.filter(target => target.topicId > 0 || !workspaceChats.has(target.chatId)),
    ...(linked || []).filter((row: any) => privateChats.has(String(row.chat_id))).map((row: any) => ({ chatId: String(row.chat_id), topicId: Number(row.message_thread_id || 0) })),
    ...shared
  ]) targets.set(`${target.chatId}:${target.topicId}`, target);
  return Promise.all([...targets.values()].map(async target => {
    try { return { ...(await upsertCard(service, token, target.chatId, summary, target.topicId)), ok: true }; }
    catch (error) { return { ...target, ok: false, error: clip((error as Error).message, 200) }; }
  }));
}

function emailHtml(body: string) {
  return `<!doctype html><html lang="uk"><head><meta charset="utf-8"></head><body style="margin:0;padding:24px 12px;background:#f4f4f1;color:#202020;font-family:Arial,Helvetica,sans-serif"><div style="max-width:620px;margin:0 auto;padding:22px 24px;border:1px solid #dedede;border-radius:12px;background:#fff;font-size:15px;line-height:1.6">${body.split("\n").join("<br>\n").replace(/<a href=/g, '<a style="color:#202020;font-weight:700" href=')}</div></body></html>`;
}
function emailText(body: string) {
  return body.replace(/<a href="([^"]*)">([^<]*)<\/a>/g, "$2: $1").replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}
async function sendEmail(apiKey: string, from: string, to: string[], subject: string, body: string, logId: number | null) {
  try {
    const response = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json", ...(logId ? { "Idempotency-Key": `crm-notify-${logId}` } : {}) },
      body: JSON.stringify({ from, to, subject, html: emailHtml(body), text: emailText(body) })
    });
    const result = await response.json().catch(() => ({}));
    return response.ok && result?.id ? { ok: true, recipients: to.length, id: String(result.id) }
      : { ok: false, recipients: to.length, error: clip(result?.message || result?.error || `HTTP ${response.status}`, 200) };
  } catch (error) {
    return { ok: false, recipients: to.length, error: clip((error as Error).message, 200) };
  }
}

async function handleNotification(service: any, payload: Record<string, unknown>) {
  const kind = String(payload.kind || "");
  const number = Number(payload.number);
  const logId = Number(payload.logId) || null;
  if (!["order", "order_update", "lead", "lead_update", "test", "setup", "menu"].includes(kind)
      || (!["test", "setup", "menu"].includes(kind) && !(Number.isInteger(number) && number > 0))) return json({ message: "Bad request" }, 400);
  const finish = async (status: "sent" | "error", reason: string, details: Record<string, unknown>) => {
    if (logId) await service.from("crm_notification_log")
      .update({ status, reason: clip(reason, 500), details, updated_at: new Date().toISOString() }).eq("id", logId);
    return json({ status, reason, ...details }, status === "sent" ? 200 : 500);
  };
  try {
    const token = Deno.env.get("TELEGRAM_BOT_TOKEN") || "";
    let webhook: WebhookStatus | null = null;
    let webhookError = "";
    try { if (kind === "setup") webhook = await ensureTelegramWebhook(token); }
    catch (error) { webhookError = clip((error as Error).message || "Не вдалося налаштувати webhook.", 300); }
    if (kind === "setup") {
      return webhook
        ? json({ status: "ready", webhook })
        : json({ status: "error", reason: webhookError }, 500);
    }
    if (kind === "menu") {
      const accounts = await activeStaff(service);
      const telegram = token ? await Promise.all((accounts || []).map(async (account: any) => {
        const chatId = String(account.telegram_chat_id);
        try { await sendMenu(token, chatId, helpText()); return { chatId, ok: true }; }
        catch (error) { return { chatId, ok: false, error: clip((error as Error).message, 200) }; }
      })) : [];
      const delivered = telegram.filter(item => item.ok).length;
      return delivered ? finish("sent", webhookError, { telegram, webhook })
        : finish("error", webhookError || "Немає прив’язаних менеджерів.", { telegram, webhook });
    }
    const resendKey = Deno.env.get("RESEND_API_KEY") || "";
    const emailFrom = (Deno.env.get("NOTIFY_EMAIL_FROM") || "").trim();
    const { data: setting, error: settingsError } = await service.from("site_settings").select("value").eq("key", "notifications").maybeSingle();
    if (settingsError) throw new Error(settingsError.message);
    const chatIds: string[] = Array.isArray(setting?.value?.telegramChatIds) ? setting.value.telegramChatIds.map(String) : [];
    const emails: string[] = (Array.isArray(setting?.value?.emails) ? setting.value.emails.map(String) : [])
      .filter((address: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address));
    const isUpdate = kind.endsWith("_update");
    if (kind === "test") {
      const body = `<b>Тестове повідомлення</b>\nTelegram-бот CRM підключений.\n<a href="${html(`${baseUrl()}/admin/settings`)}">Налаштування</a>`;
      const shared = await workspaceTargets(service);
      if (!shared.length && !chatIds.length) {
        const owners = (await activeStaff(service)).filter(account => account.staff_role === "owner");
        chatIds.push(...owners.map(account => String(account.telegram_chat_id)));
      }
      const sharedChats = new Set(shared.map(target => target.chatId));
      const targets: CardTarget[] = [
        ...chatIds.filter(chatId => !sharedChats.has(chatId)).map(chatId => ({ chatId, topicId: 0 })),
        ...shared
      ];
      const telegram = token ? await Promise.all(targets.map(async target => {
        try {
          await telegramApi(token, "sendMessage", {
            chat_id: target.chatId, ...(target.topicId > 0 ? { message_thread_id: target.topicId } : {}),
            text: body, parse_mode: "HTML", disable_web_page_preview: true
          });
          return { ...target, ok: true };
        }
        catch (error) { return { ...target, ok: false, error: clip((error as Error).message, 200) }; }
      })) : [];
      const email = resendKey && emailFrom && emails.length ? await sendEmail(resendKey, emailFrom, emails, "Тестове повідомлення — CRM Софіївка", body, logId) : null;
      const delivered = telegram.filter(item => item.ok).length + (email?.ok ? 1 : 0);
      return delivered ? finish("sent", webhookError, { telegram, email, webhook })
        : finish("error", webhookError || "Немає доступного каналу доставки.", { telegram, email, webhook });
    }
    const entityType: EntityType = kind.startsWith("order") ? "order" : "lead";
    const summary = await loadSummary(service, entityType, number);
    const body = renderCard(summary, baseUrl());
    const telegram = token ? await refreshCards(service, token, summary, chatIds.map(chatId => ({ chatId, topicId: 0 }))) : [];
    const email = !isUpdate && resendKey && emailFrom && emails.length
      ? await sendEmail(resendKey, emailFrom, emails, subjectText(`${entityType === "order" ? "Нове замовлення" : "Нова заявка"} №${number} — ${summary.contactName}`), body, logId) : null;
    const delivered = telegram.filter(item => item.ok).length + (email?.ok ? 1 : 0);
    const problems = [...telegram.filter(item => !item.ok).map(item => `Telegram ${item.chatId}/${item.topicId}: ${item.error}`), ...(email && !email.ok ? [`Email: ${email.error}`] : [])];
    return delivered ? finish("sent", problems.join("; "), { telegram, email })
      : finish("error", problems.join("; ") || "Немає доступного каналу доставки.", { telegram, email });
  } catch (error) {
    return finish("error", (error as Error).message || "Невідома помилка.", {});
  }
}

const MENU = {
  new: "🆕 Нові", mine: "👤 Мої", orders: "🛒 Замовлення", leads: "📨 Заявки",
  group: "🏢 Робоча група", help: "ℹ️ Допомога"
} as const;
const MENU_LABELS = new Set<string>(Object.values(MENU));

function mainKeyboard() {
  return {
    keyboard: [
      [{ text: MENU.new }, { text: MENU.mine }],
      [{ text: MENU.orders }, { text: MENU.leads }],
      [{ text: MENU.group }, { text: MENU.help }]
    ],
    is_persistent: true,
    resize_keyboard: true,
    input_field_placeholder: "Оберіть дію"
  };
}
function groupConnectKeyboard() {
  const username = (Deno.env.get("TELEGRAM_BOT_USERNAME") || "sofiivkaweb_bot").replace(/^@/, "");
  return { inline_keyboard: [[{ text: "➕ Додати бота в групу", url: `https://t.me/${username}?startgroup=crm` }]] };
}
async function sendText(token: string, chatId: string, text: string, replyMarkup?: Record<string, unknown>, topicId = 0) {
  return telegramApi(token, "sendMessage", {
    chat_id: chatId, ...(topicId > 0 ? { message_thread_id: topicId } : {}),
    text, parse_mode: "HTML", disable_web_page_preview: true, ...(replyMarkup ? { reply_markup: replyMarkup } : {})
  });
}
async function sendMenu(token: string, chatId: string, text: string) {
  return sendText(token, chatId, text, mainKeyboard());
}
function helpText() {
  return [
    "<b>CRM ТД «Софіївка»</b>", "",
    "Користуйтеся постійними кнопками внизу чату:",
    `• ${MENU.new} — неприйняті задачі`, `• ${MENU.mine} — ваші активні задачі`,
    `• ${MENU.orders} і ${MENU.leads} — усі активні записи`,
    "", "Взяти задачу, змінити статус або додати коментар можна кнопками під її карткою."
  ].join("\n");
}
function groupHelpText() {
  return [
    "<b>Спільна CRM-група</b>", "",
    "1. Створіть приватну супергрупу й увімкніть у ній Теми.",
    "2. Додайте бота кнопкою нижче.",
    "3. Призначте бота адміністратором із правом керувати темами.",
    "4. Власник або адміністратор CRM із правами адміністратора групи має натиснути «Підключити CRM» у групі.",
    "", "Після цього бот сам створить гілки <b>🛒 Замовлення</b> та <b>📨 Заявки</b>."
  ].join("\n");
}
async function sendQueue(service: any, token: string, telegramUserId: string, scope: "mine" | "new" | "all", entityFilter?: EntityType) {
  const { data, error } = await service.rpc("telegram_crm_queue", {
    telegram_user_id: telegramUserId, queue_scope: scope, entity_filter: entityFilter || null
  });
  if (error) throw new Error(error.message);
  const rows = Array.isArray(data) ? data : [];
  if (!rows.length) {
    const empty = scope === "mine" ? "Активних задач у вас немає."
      : scope === "new" ? "Нових неприйнятих задач немає."
      : entityFilter === "order" ? "Активних замовлень немає." : "Активних заявок немає.";
    return sendMenu(token, telegramUserId, empty);
  }
  const lines = rows.map((row: any, index: number) => {
    const type = row.entityType === "order" ? "🛒" : "📨";
    const path = row.entityType === "order" ? "orders" : "leads";
    const status = row.entityType === "order" ? ORDER_STATUS[row.status] : LEAD_STATUS[row.status];
    const owner = row.assignedName ? html(clip(row.assignedName, 50)) : "Без менеджера · " + waitLabel(row.createdAt);
    return `${index + 1}. ${type} <a href="${html(`${baseUrl()}/admin/${path}/${row.number}`)}">№${html(row.number)}</a> · ${html(clip(row.contactName, 60))} · ${html(status || row.status)} · ${owner}`;
  });
  const title = scope === "mine" ? "Мої активні" : scope === "new" ? "Нові задачі"
    : entityFilter === "order" ? "Активні замовлення" : "Активні заявки";
  for (let i = 0; i < rows.length; i += 8) {
    const buttons = rows.slice(i, i + 8).map((row: any) => ({
      text: `${row.entityType === "order" ? "🛒" : "📨"} №${row.number}`,
      callback_data: `v:${row.entityType === "order" ? "o" : "l"}:${row.number}`
    }));
    const keyboard = [];
    for (let j = 0; j < buttons.length; j += 2) keyboard.push(buttons.slice(j, j + 2));
    await sendText(token, telegramUserId, `<b>${title}</b>\n${lines.slice(i, i + 8).join("\n")}\n\nОберіть картку нижче.`, { inline_keyboard: keyboard });
  }
}

type ActiveStaff = { staff_id: string; telegram_user_id: number; telegram_chat_id: number; staff_role: string };
async function activeStaff(service: any): Promise<ActiveStaff[]> {
  const { data, error } = await service.rpc("_telegram_staff");
  if (error) throw new Error(error.message);
  return data || [];
}

async function linkedAccount(service: any, telegramUserId: string) {
  return (await activeStaff(service)).find(account => String(account.telegram_user_id) === telegramUserId);
}

async function offerWorkspace(token: string, chatId: string) {
  return sendText(token, chatId,
    "Після підключення всі учасники групи бачитимуть дані клієнтів. Перевірте склад приватної групи та ввімкніть Теми.",
    { inline_keyboard: [[{ text: "Підключити CRM", callback_data: "connect" }]] });
}

async function configureWorkspace(service: any, token: string, chat: Record<string, any>, telegramUserId: string) {
  const chatId = String(chat?.id || "");
  const account = await linkedAccount(service, telegramUserId);
  if (!account || !["owner", "admin"].includes(account.staff_role)) throw new Error("Підключення доступне власнику або адміністратору CRM.");
  const group = await telegramApi(token, "getChat", { chat_id: chatId });
  if (group.type !== "supergroup" || !group.is_forum || group.username || group.active_usernames?.length) {
    throw new Error("Потрібна приватна супергрупа з увімкненими темами.");
  }
  const actor = await telegramApi(token, "getChatMember", { chat_id: chatId, user_id: Number(telegramUserId) });
  if (!["creator", "administrator"].includes(actor.status)) throw new Error("Потрібні права адміністратора групи.");

  const bot = await telegramApi(token, "getMe", {});
  const membership = await telegramApi(token, "getChatMember", { chat_id: chatId, user_id: bot.id });
  if (membership.status !== "administrator" || membership.can_manage_topics !== true) {
    throw new Error("Призначте бота адміністратором і дозвольте керувати темами.");
  }

  const { data: existing, error: existingError } = await service.from("crm_telegram_workspaces")
    .select("orders_topic_id,leads_topic_id").eq("chat_id", chatId).maybeSingle();
  if (existingError) throw new Error(existingError.message);
  let ordersTopicId = Number(existing?.orders_topic_id || 0);
  let leadsTopicId = Number(existing?.leads_topic_id || 0);
  const created = !ordersTopicId || !leadsTopicId;
  if (!ordersTopicId) {
    const topic = await telegramApi(token, "createForumTopic", { chat_id: chatId, name: "🛒 Замовлення" });
    ordersTopicId = Number(topic.message_thread_id);
  }
  if (!leadsTopicId) {
    const topic = await telegramApi(token, "createForumTopic", { chat_id: chatId, name: "📨 Заявки" });
    leadsTopicId = Number(topic.message_thread_id);
  }
  const { error: saveError } = await service.from("crm_telegram_workspaces").upsert({
    chat_id: chatId, chat_title: clip(chat?.title || "Робоча група", 255),
    orders_topic_id: ordersTopicId, leads_topic_id: leadsTopicId,
    configured_by: account.staff_id, active: true, updated_at: new Date().toISOString()
  }, { onConflict: "chat_id" });
  if (saveError) throw new Error(saveError.message);

  if (created) {
    const markup = { inline_keyboard: [[{ text: "Відкрити адмінку ↗", url: `${baseUrl()}/admin` }]] };
    await sendText(token, chatId, "<b>Гілка замовлень готова.</b>\nНові замовлення та всі зміни статусів з’являтимуться тут.", markup, ordersTopicId);
    await sendText(token, chatId, "<b>Гілка заявок готова.</b>\nЗворотні дзвінки, звернення та специфікації з’являтимуться тут.", markup, leadsTopicId);
  }
  return { chatId, ordersTopicId, leadsTopicId, created };
}

async function handleMembershipUpdate(service: any, token: string, membership: Record<string, any>) {
  const chat = membership.chat || {};
  const chatId = String(chat.id || "");
  const status = String(membership.new_chat_member?.status || "");
  if (!chatId || chat.type === "private") return;
  if (status !== "administrator" || !membership.new_chat_member?.can_manage_topics) {
    const { error } = await service.from("crm_telegram_workspaces").update({ active: false }).eq("chat_id", chatId);
    if (error) throw new Error(error.message);
    return;
  }
  await offerWorkspace(token, chatId);
}

async function beginNote(service: any, token: string, callback: Record<string, any>, entityType: EntityType, number: number) {
  const telegramUserId = String(callback.from?.id || "");
  const account = await linkedAccount(service, telegramUserId);
  if (!account) throw new Error("Спочатку прив’яжіть Telegram у профілі адмінки.");
  const prompt = await sendText(token, String(account.telegram_chat_id),
    `💬 Дайте відповідь на це повідомлення, щоб додати коментар до ${entityType === "order" ? "замовлення" : "заявки"} №${number}.`,
    { force_reply: true, input_field_placeholder: "Текст коментаря" });
  const { error } = await service.from("crm_telegram_pending_actions").upsert({
    telegram_user_id: telegramUserId, prompt_message_id: prompt.message_id, action: "note", entity_type: entityType, entity_number: number,
    expires_at: new Date(Date.now() + 15 * 60 * 1000).toISOString(), updated_at: new Date().toISOString()
  }, { onConflict: "telegram_user_id" });
  if (error) throw new Error(error.message);
}

async function handlePendingNote(service: any, token: string, message: Record<string, any>, text: string) {
  if (!message.reply_to_message?.from?.is_bot || MENU_LABELS.has(text) || text.startsWith("/")) return false;
  const telegramUserId = String(message.from?.id || "");
  const { data: pending, error } = await service.from("crm_telegram_pending_actions")
    .select("entity_type,entity_number,expires_at,prompt_message_id").eq("telegram_user_id", telegramUserId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!pending?.prompt_message_id || Number(pending.prompt_message_id) !== message.reply_to_message.message_id) return false;
  if (new Date(pending.expires_at).getTime() <= Date.now()) {
    await service.from("crm_telegram_pending_actions").delete().eq("telegram_user_id", telegramUserId);
    return false;
  }
  if (text.length < 2) {
    await sendText(token, String(message.chat.id), "Коментар закороткий. Дайте відповідь на запит коментаря щонайменше двома символами.");
    return true;
  }
  const { data, error: actionError } = await service.rpc("telegram_crm_action", {
    telegram_user_id: telegramUserId, entity_type: pending.entity_type,
    entity_number: Number(pending.entity_number), action_name: "note", action_value: text
  });
  if (actionError) throw new Error(actionError.message);
  await service.from("crm_telegram_pending_actions").delete().eq("telegram_user_id", telegramUserId).eq("prompt_message_id", pending.prompt_message_id);
  await refreshCards(service, token, data as CrmSummary, []);
  await sendMenu(token, String(message.chat.id), "✅ Коментар додано до історії CRM.");
  return true;
}

async function processUpdate(service: any, token: string, update: Record<string, any>) {
  if (update.my_chat_member) return void await handleMembershipUpdate(service, token, update.my_chat_member);
  const callback = update.callback_query;
  if (callback) {
    if (callback.data === "connect") {
      let text = "Гілки замовлень і заявок підключено.";
      try { await configureWorkspace(service, token, callback.message?.chat, String(callback.from?.id || "")); }
      catch (error) { text = clip((error as Error).message, 180); }
      return void await telegramApi(token, "answerCallbackQuery", { callback_query_id: callback.id, text, show_alert: true });
    }
    const match = String(callback.data || "").match(/^(c|s|n|v):(o|l):(\d+)(?::([a-z_]+))?$/);
    if (!match) return void await telegramApi(token, "answerCallbackQuery", { callback_query_id: callback.id, text: "Невідома дія.", show_alert: true });
    const entityType: EntityType = match[2] === "o" ? "order" : "lead";
    try {
      if (match[1] === "v") {
        const account = await linkedAccount(service, String(callback.from?.id || ""));
        if (!account) throw new Error("Немає доступу до CRM.");
        const summary = await loadSummary(service, entityType, Number(match[3]));
        await upsertCard(service, token, String(account.telegram_chat_id), summary);
        return void await telegramApi(token, "answerCallbackQuery", { callback_query_id: callback.id, text: "Картку відкрито в особистому чаті." });
      }
      if (match[1] === "n") {
        await beginNote(service, token, callback, entityType, Number(match[3]));
        await telegramApi(token, "answerCallbackQuery", {
          callback_query_id: callback.id, text: "Напишіть коментар в особистому чаті з ботом."
        });
        return;
      }
      const actionName = match[1] === "c" ? "claim" : "status";
      const { data, error } = await service.rpc("telegram_crm_action", {
        telegram_user_id: String(callback.from?.id || ""), entity_type: entityType,
        entity_number: Number(match[3]), action_name: actionName, action_value: match[4] || null
      });
      if (error) throw new Error(error.message);
      const summary = data as CrmSummary;
      await refreshCards(service, token, summary, []);
      await telegramApi(token, "answerCallbackQuery", { callback_query_id: callback.id, text: actionName === "claim" ? "Задачу призначено вам." : `Статус: ${summary.entityType === "order" ? ORDER_STATUS[summary.status] : LEAD_STATUS[summary.status]}` });
    } catch (error) {
      await telegramApi(token, "answerCallbackQuery", { callback_query_id: callback.id, text: clip((error as Error).message, 180), show_alert: true });
    }
    return;
  }

  const message = update.message;
  const text = String(message?.text || "").trim();
  if (!message || !text) return;
  const chatId = String(message.chat?.id || "");
  const userId = String(message.from?.id || "");
  const privateChat = message.chat?.type === "private";
  const [rawCommand, ...parts] = text.split(/\s+/);
  const command = rawCommand.toLowerCase().split("@")[0];
  if (command === "/start") {
    if (!privateChat) return void await offerWorkspace(token, chatId);
    const code = String(parts[0] || "").toUpperCase();
    if (!code) {
      const account = await linkedAccount(service, userId);
      return void await sendMenu(token, chatId, account ? helpText()
        : "Створіть одноразовий код в адмінці: профіль → Telegram, а потім відкрийте посилання прив’язки.");
    }
    const { data, error } = await service.rpc("telegram_link_staff", {
      link_code: code, telegram_user_id: userId, telegram_chat_id: chatId,
      telegram_username: message.from?.username || null, telegram_first_name: message.from?.first_name || ""
    });
    if (error) throw new Error(error.message);
    return void await sendMenu(token, chatId, `✅ Telegram прив’язано до профілю <b>${html(data.name)}</b>.\n\n${helpText()}`);
  }
  if (command === "/chatid") return void await sendText(token, chatId, `Chat ID: <code>${html(chatId)}</code>`);
  if (!privateChat || chatId !== userId) return;
  if (!await linkedAccount(service, userId)) return void await sendText(token, chatId, "Прив’яжіть Telegram до активного профілю в адмінці.");
  if (await handlePendingNote(service, token, message, text)) return;
  if (text === MENU.help || command === "/help" || command === "/menu") return void await sendMenu(token, chatId, helpText());
  if (text === MENU.group) return void await sendText(token, chatId, groupHelpText(), groupConnectKeyboard());
  if (text === MENU.mine || command === "/mine") return void await sendQueue(service, token, userId, "mine");
  if (text === MENU.new || command === "/new") return void await sendQueue(service, token, userId, "new");
  if (text === MENU.orders) return void await sendQueue(service, token, userId, "all", "order");
  if (text === MENU.leads) return void await sendQueue(service, token, userId, "all", "lead");
  if (command === "/order" || command === "/lead") {
    const number = Number(parts[0]);
    if (!Number.isInteger(number) || number <= 0) return void await sendText(token, chatId, `Формат: <code>${command} 1048</code>`);
    return void await upsertCard(service, token, chatId, await loadSummary(service, command === "/order" ? "order" : "lead", number));
  }
  if (command === "/note") {
    const entityType = parts.shift(); const number = Number(parts.shift()); const note = parts.join(" ").trim();
    if (!(["order", "lead"].includes(entityType)) || !Number.isInteger(number) || note.length < 2) return void await sendText(token, chatId, "Формат: <code>/note order 1048 текст коментаря</code>");
    const { data, error } = await service.rpc("telegram_crm_action", {
      telegram_user_id: userId, entity_type: entityType, entity_number: number, action_name: "note", action_value: note
    });
    if (error) throw new Error(error.message);
    await refreshCards(service, token, data as CrmSummary, []);
    return void await sendText(token, chatId, "✅ Коментар додано до історії CRM.");
  }
  await sendMenu(token, chatId, helpText());
}

async function handleWebhook(service: any, payload: Record<string, any>) {
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN") || "";
  if (!token) return json({ message: "Telegram is not configured" }, 503);
  const updateId = Number(payload.update_id);
  if (!Number.isInteger(updateId)) return json({ ok: true });
  const kind = payload.callback_query ? "callback_query" : payload.message ? "message"
    : payload.my_chat_member ? "my_chat_member" : "other";
  const inserted = await service.from("crm_telegram_updates").insert({ update_id: updateId, kind }).select("update_id").maybeSingle();
  if (inserted.error?.code === "23505") {
    const { data: existing } = await service.from("crm_telegram_updates").select("status").eq("update_id", updateId).maybeSingle();
    if (existing?.status !== "error") return json({ ok: true, duplicate: true });
    await service.from("crm_telegram_updates").update({ status: "processing", error: "", processed_at: null }).eq("update_id", updateId);
  } else if (inserted.error) throw new Error(inserted.error.message);
  try {
    await processUpdate(service, token, payload);
    await service.from("crm_telegram_updates").update({ status: "processed", processed_at: new Date().toISOString() }).eq("update_id", updateId);
  } catch (error) {
    const message = clip((error as Error).message, 500);
    await service.from("crm_telegram_updates").update({ status: "error", error: message, processed_at: new Date().toISOString() }).eq("update_id", updateId);
    if (payload.message?.chat?.id) await sendText(token, String(payload.message.chat.id), `Не вдалося виконати дію: ${html(message)}`).catch(() => {});
  }
  return json({ ok: true });
}

export function isBotRequest(request: Request) {
  const hasInternal = Boolean(request.headers.get("x-crm-notify-secret"));
  const hasWebhook = Boolean(request.headers.get("X-Telegram-Bot-Api-Secret-Token"));
  return hasInternal || hasWebhook;
}

export async function handleBotRequest(request: Request) {
  if (request.method !== "POST") return json({ message: "Method not allowed" }, 405);
  let payload: Record<string, unknown>;
  try { payload = await request.json(); } catch { return json({ message: "Bad request" }, 400); }
  const service = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const internalSecret = Deno.env.get("CRM_NOTIFY_SECRET") || "";
  const webhookSecret = Deno.env.get("TELEGRAM_WEBHOOK_SECRET") || "";
  const givenInternal = request.headers.get("x-crm-notify-secret") || "";
  const givenWebhook = request.headers.get("X-Telegram-Bot-Api-Secret-Token") || "";
  if (internalSecret.length >= 16 && sameSecret(givenInternal, internalSecret)) return handleNotification(service, payload);
  if (webhookSecret.length >= 16 && sameSecret(givenWebhook, webhookSecret)) return handleWebhook(service, payload);
  return json({ message: "Forbidden" }, 403);
}
