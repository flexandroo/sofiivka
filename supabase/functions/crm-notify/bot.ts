import { createClient } from "jsr:@supabase/supabase-js@2";
import {
  actionKeyboard, clip, type CrmSummary, type EntityType, entityUrl, html,
  LEAD_STATUS, ORDER_STATUS, renderCard, subjectText
} from "./render.ts";

const DEFAULT_ADMIN_BASE_URL = "https://sofievka.vercel.app";
const RESEND_ENDPOINT = "https://api.resend.com/emails";
type WebhookStatus = { ok: true; username: string; url: string; pendingUpdateCount: number };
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
    allowed_updates: ["message", "callback_query"],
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

async function upsertCard(service: any, token: string, chatId: string, summary: CrmSummary) {
  const text = renderCard(summary, baseUrl());
  const replyMarkup = actionKeyboard(summary, baseUrl());
  const { data: existing } = await service.from("crm_telegram_message_links")
    .select("message_id").eq("entity_type", summary.entityType).eq("entity_number", summary.number)
    .eq("chat_id", chatId).maybeSingle();
  if (existing?.message_id) {
    await telegramApi(token, "editMessageText", {
      chat_id: chatId, message_id: existing.message_id, text, parse_mode: "HTML",
      disable_web_page_preview: true, reply_markup: replyMarkup
    });
    return { chatId, messageId: existing.message_id, edited: true };
  }
  const sent = await telegramApi(token, "sendMessage", {
    chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true, reply_markup: replyMarkup
  });
  const messageId = Number(sent.message_id);
  if (messageId) await service.from("crm_telegram_message_links").upsert({
    entity_type: summary.entityType, entity_number: summary.number, chat_id: chatId,
    message_id: messageId, updated_at: new Date().toISOString()
  }, { onConflict: "entity_type,entity_number,chat_id" });
  return { chatId, messageId, edited: false };
}

async function refreshCards(service: any, token: string, summary: CrmSummary, recipients: string[]) {
  const { data: linked } = await service.from("crm_telegram_message_links")
    .select("chat_id").eq("entity_type", summary.entityType).eq("entity_number", summary.number);
  const chatIds = new Set([...recipients, ...(linked || []).map((row: any) => String(row.chat_id))]);
  return Promise.all([...chatIds].map(async chatId => {
    try { return { ...(await upsertCard(service, token, chatId, summary)), ok: true }; }
    catch (error) { return { chatId, ok: false, error: clip((error as Error).message, 200) }; }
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
  if (!["order", "order_update", "lead", "lead_update", "test", "setup"].includes(kind)
      || (!["test", "setup"].includes(kind) && !(Number.isInteger(number) && number > 0))) return json({ message: "Bad request" }, 400);
  const finish = async (status: "sent" | "error", reason: string, details: Record<string, unknown>) => {
    if (logId) await service.from("crm_notification_log")
      .update({ status, reason: clip(reason, 500), details, updated_at: new Date().toISOString() }).eq("id", logId);
    return json({ status, reason, ...details }, status === "sent" ? 200 : 500);
  };
  try {
    const token = Deno.env.get("TELEGRAM_BOT_TOKEN") || "";
    let webhook: WebhookStatus | null = null;
    let webhookError = "";
    try { webhook = await ensureTelegramWebhook(token); }
    catch (error) { webhookError = clip((error as Error).message || "Не вдалося налаштувати webhook.", 300); }
    if (kind === "setup") {
      return webhook
        ? json({ status: "ready", webhook })
        : json({ status: "error", reason: webhookError }, 500);
    }
    const resendKey = Deno.env.get("RESEND_API_KEY") || "";
    const emailFrom = (Deno.env.get("NOTIFY_EMAIL_FROM") || "").trim();
    const { data: setting } = await service.from("site_settings").select("value").eq("key", "notifications").maybeSingle();
    const chatIds: string[] = Array.isArray(setting?.value?.telegramChatIds) ? setting.value.telegramChatIds.map(String) : [];
    const emails: string[] = (Array.isArray(setting?.value?.emails) ? setting.value.emails.map(String) : [])
      .filter((address: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address));
    const isUpdate = kind.endsWith("_update");
    if (kind === "test") {
      const body = `<b>Тестове повідомлення</b>\nTelegram-бот CRM підключений.\n<a href="${html(`${baseUrl()}/admin/settings`)}">Налаштування</a>`;
      const telegram = token ? await Promise.all(chatIds.map(async chatId => {
        try { await telegramApi(token, "sendMessage", { chat_id: chatId, text: body, parse_mode: "HTML", disable_web_page_preview: true }); return { chatId, ok: true }; }
        catch (error) { return { chatId, ok: false, error: clip((error as Error).message, 200) }; }
      })) : [];
      const email = resendKey && emailFrom && emails.length ? await sendEmail(resendKey, emailFrom, emails, "Тестове повідомлення — CRM Софіївка", body, logId) : null;
      const delivered = telegram.filter(item => item.ok).length + (email?.ok ? 1 : 0);
      return delivered ? finish("sent", webhookError, { telegram, email, webhook })
        : finish("error", webhookError || "Немає доступного каналу доставки.", { telegram, email, webhook });
    }
    const entityType: EntityType = kind.startsWith("order") ? "order" : "lead";
    const summary = await loadSummary(service, entityType, number);
    const body = renderCard(summary, baseUrl());
    const telegram = token ? await refreshCards(service, token, summary, chatIds) : [];
    const email = !isUpdate && resendKey && emailFrom && emails.length
      ? await sendEmail(resendKey, emailFrom, emails, subjectText(`${entityType === "order" ? "Нове замовлення" : "Нова заявка"} №${number} — ${summary.contactName}`), body, logId) : null;
    const delivered = telegram.filter(item => item.ok).length + (email?.ok ? 1 : 0);
    const problems = [...telegram.filter(item => !item.ok).map(item => `Telegram ${item.chatId}: ${item.error}`), ...(email && !email.ok ? [`Email: ${email.error}`] : [])];
    return delivered ? finish("sent", problems.join("; "), { telegram, email })
      : finish("error", problems.join("; ") || "Немає доступного каналу доставки.", { telegram, email });
  } catch (error) {
    return finish("error", (error as Error).message || "Невідома помилка.", {});
  }
}

async function sendText(token: string, chatId: string, text: string) {
  return telegramApi(token, "sendMessage", { chat_id: chatId, text, parse_mode: "HTML", disable_web_page_preview: true });
}
function helpText() {
  return ["<b>CRM ТД «Софіївка»</b>", "", "/mine — мої активні задачі", "/new — нові неприйняті задачі",
    "/order 1048 — відкрити замовлення", "/lead 1021 — відкрити заявку",
    "/note order 1048 текст — додати коментар", "", "Статуси й відповідального також можна змінювати кнопками під карткою."].join("\n");
}
async function renderQueue(service: any, telegramUserId: string, scope: "mine" | "new") {
  const { data, error } = await service.rpc("telegram_crm_queue", { telegram_user_id: telegramUserId, queue_scope: scope });
  if (error) throw new Error(error.message);
  const rows = Array.isArray(data) ? data : [];
  if (!rows.length) return scope === "mine" ? "Активних задач у вас немає." : "Нових неприйнятих задач немає.";
  const lines = rows.map((row: any, index: number) => {
    const type = row.entityType === "order" ? "🛒" : "📨";
    const path = row.entityType === "order" ? "orders" : "leads";
    const status = row.entityType === "order" ? ORDER_STATUS[row.status] : LEAD_STATUS[row.status];
    return `${index + 1}. ${type} <a href="${html(`${baseUrl()}/admin/${path}/${row.number}`)}">№${html(row.number)}</a> · ${html(row.contactName)} · ${html(status || row.status)}`;
  });
  return `<b>${scope === "mine" ? "Мої активні" : "Нові задачі"}</b>\n${lines.join("\n")}`;
}

async function processUpdate(service: any, token: string, update: Record<string, any>) {
  const callback = update.callback_query;
  if (callback) {
    const match = String(callback.data || "").match(/^(c|s):(o|l):(\d+)(?::([a-z_]+))?$/);
    if (!match) return void await telegramApi(token, "answerCallbackQuery", { callback_query_id: callback.id, text: "Невідома дія.", show_alert: true });
    const entityType: EntityType = match[2] === "o" ? "order" : "lead";
    const actionName = match[1] === "c" ? "claim" : "status";
    try {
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
  if (!message || !text.startsWith("/")) return;
  const chatId = String(message.chat?.id || "");
  const userId = String(message.from?.id || "");
  const privateChat = message.chat?.type === "private";
  const [rawCommand, ...parts] = text.split(/\s+/);
  const command = rawCommand.toLowerCase().split("@")[0];
  if (command === "/start") {
    if (!privateChat) return void await sendText(token, chatId, "Для безпечної прив’язки відкрийте особистий чат із ботом.");
    const code = String(parts[0] || "").toUpperCase();
    if (!code) return void await sendText(token, chatId, "Створіть одноразовий код в адмінці: профіль → Telegram, потім надішліть <code>/start КОД</code>.");
    const { data, error } = await service.rpc("telegram_link_staff", {
      link_code: code, telegram_user_id: userId, telegram_chat_id: chatId,
      telegram_username: message.from?.username || null, telegram_first_name: message.from?.first_name || ""
    });
    if (error) throw new Error(error.message);
    return void await sendText(token, chatId, `✅ Telegram прив’язано до профілю <b>${html(data.name)}</b>.\n\n${helpText()}`);
  }
  if (command === "/chatid") return void await sendText(token, chatId, `Chat ID: <code>${html(chatId)}</code>`);
  if (!privateChat) return void await sendText(token, chatId, "Команди зі списками й даними клієнтів працюють лише в особистому чаті з ботом.");
  if (command === "/help") return void await sendText(token, chatId, helpText());
  if (command === "/mine" || command === "/new") return void await sendText(token, chatId, await renderQueue(service, userId, command === "/mine" ? "mine" : "new"));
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
  await sendText(token, chatId, helpText());
}

async function handleWebhook(service: any, payload: Record<string, any>) {
  const token = Deno.env.get("TELEGRAM_BOT_TOKEN") || "";
  if (!token) return json({ message: "Telegram is not configured" }, 503);
  const updateId = Number(payload.update_id);
  if (!Number.isInteger(updateId)) return json({ ok: true });
  const kind = payload.callback_query ? "callback_query" : payload.message ? "message" : "other";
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
