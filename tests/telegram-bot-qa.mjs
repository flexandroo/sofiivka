import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = relative => fs.readFileSync(path.join(root, relative), "utf8");
const migration = [
  read("supabase/migrations/20261215155237_telegram_crm_bot_v1.sql"),
  read("supabase/migrations/20261215163403_telegram_forum_topics_and_button_menu.sql"),
  read("supabase/migrations/20261215164132_telegram_workspace_notification_routing.sql")
].join("\n");
const index = read("supabase/functions/crm-notify/index.ts");
const bot = read("supabase/functions/crm-notify/bot.ts");
const renderSource = read("supabase/functions/crm-notify/render.ts");
const crm = read("admin/admin-crm.mjs");
const staff = read("admin/admin-staff.mjs");
const api = read("admin/admin-api.mjs");
const account = read("account-page.js");

// Data model and isolation.
for (const table of ["crm_telegram_accounts", "crm_telegram_link_codes", "crm_telegram_message_links", "crm_telegram_updates", "crm_telegram_workspaces", "crm_telegram_pending_actions"]) {
  assert.match(migration, new RegExp(`create table public\\.${table}`));
  assert.match(migration, new RegExp(`alter table public\\.${table} enable row level security`));
}
assert.match(migration, /payment_method text not null default 'after_confirmation'/);
assert.match(migration, /alter type public\.crm_lead_status add value if not exists 'cancelled'/);
assert.match(migration, /revoke all on function public\.telegram_crm_action\(bigint, text, bigint, text, text\) from public, anon, authenticated/);
assert.match(migration, /grant execute on function public\.telegram_crm_action\(bigint, text, bigint, text, text\) to service_role/);
assert.match(migration, /profile\.active and profile\.role in \('owner', 'admin', 'manager'\)/);
assert.match(migration, /for update/, "claim and status transitions lock the CRM row");
assert.match(migration, /Замовлення вже взяв у роботу/);
assert.match(migration, /Спочатку візьміть замовлення в роботу/);
assert.match(migration, /crm_activity_notify after insert on public\.crm_activity/);
assert.match(migration, /order_update/);
assert.match(migration, /lead_update/);
assert.match(migration, /unique \(entity_type, entity_number, chat_id, message_thread_id\)/);
assert.match(migration, /telegram_crm_queue\(bigint, text, text\)/);
assert.match(migration, /queue_scope not in \('mine', 'new', 'all'\)/);
assert.match(migration, /entity_filter not in \('order', 'lead'\)/);
assert.match(migration, /chat_count \+ workspace_count \+ email_count = 0/);
assert.match(migration, /'telegramWorkspaces', workspace_count/);

// Webhook verification, idempotency, message edits and guarded callbacks.
assert.match(index, /handleBotRequest/);
assert.match(bot, /TELEGRAM_WEBHOOK_SECRET/);
assert.match(bot, /setWebhook/);
assert.match(bot, /getMe/);
assert.match(bot, /getWebhookInfo/);
assert.match(bot, /Не задано TELEGRAM_BOT_TOKEN/);
assert.match(bot, /status: "ready"/);
assert.match(bot, /X-Telegram-Bot-Api-Secret-Token/);
assert.match(bot, /crm_telegram_updates/);
assert.match(bot, /editMessageText/);
assert.match(bot, /answerCallbackQuery/);
assert.match(bot, /createForumTopic/);
assert.match(bot, /my_chat_member/);
assert.match(bot, /message_thread_id/);
assert.match(bot, /is_persistent: true/);
assert.match(bot, /🆕 Нові/);
assert.match(bot, /🏢 Робоча група/);
assert.match(bot, /crm_telegram_pending_actions/);
assert.match(bot, /kind === "menu"/);
assert.match(bot, /telegram_crm_action/);
assert.match(bot, /telegram_link_staff/);
assert.match(bot, /\/mine/);
assert.match(bot, /\/new/);
assert.doesNotMatch(bot, /service[_-]?role[^\n]*NEXT_PUBLIC/i);

// Admin wiring for payment and self-service Telegram linking.
assert.match(crm, /paymentMethod/);
assert.match(crm, /Після підтвердження менеджером/);
assert.match(crm, /cancelled: \{ label: "Скасовано"/);
assert.match(api, /admin_telegram_connection/);
assert.match(api, /admin_telegram_create_link_code/);
assert.match(api, /admin_telegram_disconnect/);
assert.match(staff, /data-telegram-code/);
assert.match(staff, /\/start \$\{result\.code\}/);
assert.match(account, /PAYMENT_METHOD\[order\.paymentMethod\]/);
assert.match(migration, /'paymentMethod', (?:o|crm_order)\.payment_method/);
assert.match(migration, /'utm', target\.utm/);
assert.match(migration, /'saleUnit', item\.sale_unit/);

// Renderer: product list, payment, escaping and callback size.
assert.match(renderSource, /<b>Товари<\/b>/);
const renderModule = await import(pathToFileURL(path.join(root, "supabase/functions/crm-notify/render.ts")).href);
const summary = {
  entityType: "order", number: 1048, status: "new", contactName: "Іван <script>",
  contactPhone: "+380501112233", deliveryMethod: "carrier", deliveryCity: "Київ",
  deliveryPoint: "НП №4", paymentMethod: "cash_on_delivery", itemsCount: 2,
  itemsTotal: 39800, discountAmount: 0, assignedTo: null,
  items: [
    { sku: "BAXI-24", title: "Котел BAXI <b>ECO</b>", quantity: 1, unitAmount: 31200, lineTotal: 31200 },
    { sku: "GR-25", title: "Насос Grundfos", quantity: 2, unitAmount: 4300, lineTotal: 8600 }
  ]
};
const card = renderModule.renderCard(summary, "https://sofievka.vercel.app");
assert.match(card, /Котел BAXI &lt;b&gt;ECO&lt;\/b&gt;/);
assert.match(card, /Післяплата/);
assert.match(card, /2 × 4[\s ]?300 грн = 8[\s ]?600 грн/);
assert.doesNotMatch(card, /<script>/);
const keyboard = renderModule.actionKeyboard(summary, "https://sofievka.vercel.app");
const callbacks = keyboard.inline_keyboard.flat().map(button => button.callback_data).filter(Boolean);
assert.ok(callbacks.includes("c:o:1048"));
assert.ok(callbacks.includes("n:o:1048"));
assert.ok(callbacks.every(value => new TextEncoder().encode(value).length <= 64));
const claimedKeyboard = renderModule.actionKeyboard({ ...summary, assignedTo: "staff-1", assignedName: "Олена" }, "https://sofievka.vercel.app");
const claimedCallbacks = claimedKeyboard.inline_keyboard.flat().map(button => button.callback_data).filter(Boolean);
assert.ok(claimedCallbacks.includes("s:o:1048:confirmed"));

const longItems = Array.from({ length: 40 }, () => ({
  sku: "B".repeat(60), title: "Довгий код & модель ".repeat(10), quantity: 99, unitAmount: 500, lineTotal: 49500
}));
const longCard = renderModule.renderCard({ ...summary, contactName: "І".repeat(160), contactEmail: "i".repeat(245),
  customerComment: "І".repeat(500), items: longItems }, "https://sofievka.vercel.app");
assert.ok(longCard.replace(/<[^>]*>/g, "").replaceAll("&amp;", "&").length < 4096);
assert.match(longCard, /…ще \d+ поз\./);
assert.match(longCard, /Післяплата/);
assert.match(longCard, /Відкрити в адмінці/);
assert.equal(renderModule.waitLabel(new Date(Date.now() - 7500000).toISOString()), "2 год 5 хв");

// Run the webhook dispatcher with a fake service and Telegram transport. No network.
const { stripTypeScriptTypes } = await import("node:module");
const code = stripTypeScriptTypes(bot.slice(bot.indexOf("const DEFAULT_ADMIN_BASE_URL"), bot.indexOf("async function handleWebhook")));
const sent = [];
const called = [];
const staffAccount = { telegram_user_id: 123, telegram_chat_id: 123, staff_role: "manager" };
const fake = {
  rpc: async name => {
    called.push(name);
    if (name === "_telegram_staff") return { data: [staffAccount] };
    if (name === "telegram_crm_queue") return { data: [summary] };
    assert.fail("Unexpected RPC " + name);
  },
  from: () => assert.fail("Unexpected table access")
};
const dispatch = new Function("fetch", "Deno", ...Object.keys(renderModule), code + "\nreturn processUpdate;")(
  async (url, request) => {
    sent.push(JSON.parse(request.body));
    return { json: async () => ({ ok: true, result: {} }) };
  },
  { env: { get: () => "" } }, ...Object.values(renderModule)
);
const message = (id, text) => ({ message: { from: { id }, chat: { id, type: "private" }, text } });
await dispatch(fake, "fake", message(777, "/order 1048"));
await dispatch(fake, "fake", message(777, "/lead 1048"));
await dispatch(fake, "fake", { callback_query: { id: "fake", from: { id: 777 }, data: "v:o:1048" } });
assert.ok(called.every(name => name === "_telegram_staff"));
assert.ok(sent.every(item => !item.text.includes("Іван")));
await dispatch(fake, "fake", message(123, "🆕 Нові"));
assert.equal(sent.at(-1).reply_markup.inline_keyboard[0][0].callback_data, "v:o:1048");
await dispatch(fake, "fake", message(123, "Звичайне повідомлення"));
assert.ok(!called.includes("telegram_crm_action"));

console.log(JSON.stringify({ status: "ok", suite: "telegram-bot-qa" }));
