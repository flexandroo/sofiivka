import assert from "node:assert/strict";

const STAFF = {
  first: "00000000-0000-4000-8000-000000000091",
  second: "00000000-0000-4000-8000-000000000092"
};

async function as(db, role, userId, fn) {
  await db.exec("reset role");
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [userId || ""]);
  await db.query("select set_config('request.headers', $1, false)", [JSON.stringify({ "x-forwarded-for": "203.0.113.91" })]);
  if (role) await db.exec(`set role ${role}`);
  try { return await fn(); } finally { await db.exec("reset role"); }
}

async function expectError(promise, pattern, label) {
  try { await promise; } catch (error) {
    assert.match(error.message, pattern, `${label}: ${error.message}`);
    return;
  }
  assert.fail(`${label}: expected error`);
}

const one = async (db, sql, params = []) => (await db.query(sql, params)).rows[0];

export async function run(db) {
  const brand = await one(db, "select internal_id from public.brands order by stable_id limit 1");
  const category = await one(db, "select internal_id from public.categories where level = (select max(level) from public.categories) order by stable_id limit 1");
  await db.query(`insert into public.products (legacy_id, sku, slug, title, short_title, model, brand_id, primary_category_id,
      amount, price_status, inventory_status, publication_status)
    values ('tg-product', 'TG-24', 'tg-product', 'Котел для Telegram', 'Котел', 'TG24', $1, $2, 25000, 'known', 'in_stock', 'published')`,
    [brand.internal_id, category.internal_id]);
  await db.query("insert into auth.users (id, email) values ($1, 'first@example.test'), ($2, 'second@example.test')", [STAFF.first, STAFF.second]);
  await db.query("insert into public.admin_profiles (user_id, name, role) values ($1, 'Перший менеджер', 'manager'), ($2, 'Другий менеджер', 'manager')", [STAFF.first, STAFF.second]);

  const order = (await as(db, "anon", null, () => one(db, "select public.crm_submit_order($1) r", [{
    name: "Іван Тест", phone: "0501112233", delivery: "carrier", city: "Київ", deliveryPoint: "НП 4",
    items: [{ id: "tg-product", quantity: 2 }]
  }]))).r;
  const lead = (await as(db, "anon", null, () => one(db, "select public.crm_submit_lead($1) r", [{
    type: "callback", name: "Олена Тест", phone: "0671112233"
  }]))).r;

  // Payment is explicit in the read model and editable from admin.
  let detail = (await as(db, "authenticated", STAFF.first, () => one(db, "select public.admin_crm_get_order($1) r", [order.number]))).r;
  assert.equal(detail.order.paymentMethod, "after_confirmation");
  detail = (await as(db, "authenticated", STAFF.first, () => one(db,
    "select public.admin_crm_update_order($1, $2, $3) r", [order.number, { paymentMethod: "cash_on_delivery" }, detail.order.updatedAt]))).r;
  assert.equal(detail.order.paymentMethod, "cash_on_delivery");
  await expectError(as(db, "authenticated", STAFF.first, () => db.query(
    "select public.admin_crm_update_order($1, $2, null)", [order.number, { paymentMethod: "crypto" }])), /спосіб оплати/, "invalid payment");

  // One-time manager linking.
  const firstCode = (await as(db, "authenticated", STAFF.first, () => one(db, "select public.admin_telegram_create_link_code() r"))).r.code;
  assert.match(firstCode, /^[A-Z0-9]{10}$/);
  const linkedFirst = (await as(db, "service_role", null, () => one(db,
    "select public.telegram_link_staff($1, $2, $3, $4, $5) r", [firstCode, "910001", "910001", "first_manager", "Перший"]))).r;
  assert.equal(linkedFirst.staffId, STAFF.first);
  assert.equal((await db.query("select * from public._telegram_staff()")).rows.length, 1);
  await db.query("update public.admin_profiles set active=false where user_id=$1", [STAFF.first]);
  assert.equal((await db.query("select * from public._telegram_staff()")).rows.length, 0);
  await db.query("update public.admin_profiles set active=true where user_id=$1", [STAFF.first]);
  await expectError(as(db, "service_role", null, () => db.query(
    "select public.telegram_link_staff($1, $2, $3, null, '')", [firstCode, "910001", "910001"])), /недійсний|минув/, "one use code");
  const connection = (await as(db, "authenticated", STAFF.first, () => one(db, "select public.admin_telegram_connection() r"))).r;
  assert.equal(connection.linked, true);
  assert.equal(connection.username, "first_manager");

  const secondCode = (await as(db, "authenticated", STAFF.second, () => one(db, "select public.admin_telegram_create_link_code() r"))).r.code;
  await as(db, "service_role", null, () => one(db,
    "select public.telegram_link_staff($1, $2, $3, null, $4) r", [secondCode, "920002", "920002", "Другий"]));

  // First click atomically claims the order; the second manager cannot steal it.
  const claimed = (await as(db, "service_role", null, () => one(db,
    "select public.telegram_crm_action($1, 'order', $2, 'claim', null) r", ["910001", order.number]))).r;
  assert.equal(claimed.assignedName, "Перший менеджер");
  assert.equal(claimed.items.length, 1);
  assert.equal(Number(claimed.items[0].lineTotal), 50000);
  assert.equal(claimed.paymentMethod, "cash_on_delivery");
  await expectError(as(db, "service_role", null, () => db.query(
    "select public.telegram_crm_action($1, 'order', $2, 'claim', null)", ["920002", order.number])), /вже взяв/, "claim race");

  const confirmed = (await as(db, "service_role", null, () => one(db,
    "select public.telegram_crm_action($1, 'order', $2, 'status', 'confirmed') r", ["910001", order.number]))).r;
  assert.equal(confirmed.status, "confirmed");
  await expectError(as(db, "service_role", null, () => db.query(
    "select public.telegram_crm_action($1, 'order', $2, 'status', 'completed')", ["910001", order.number])), /перехід/, "invalid transition");

  // Claiming a lead moves it to in_progress; cancelled is a real lead status, not spam/done.
  const claimedLead = (await as(db, "service_role", null, () => one(db,
    "select public.telegram_crm_action($1, 'lead', $2, 'claim', null) r", ["910001", lead.number]))).r;
  assert.equal(claimedLead.status, "in_progress");
  const cancelledLead = (await as(db, "service_role", null, () => one(db,
    "select public.telegram_crm_action($1, 'lead', $2, 'status', 'cancelled') r", ["910001", lead.number]))).r;
  assert.equal(cancelledLead.status, "cancelled");

  const mine = (await as(db, "service_role", null, () => one(db,
    "select public.telegram_crm_queue($1, 'mine') r", ["910001"]))).r;
  assert.equal(mine.length, 1);
  assert.equal(mine[0].entityType, "order");

  // Client roles cannot read integration tables or invoke bot-only functions.
  await expectError(as(db, "anon", null, () => db.query("select * from public.crm_telegram_accounts")), /permission denied/, "anon account table");
  await expectError(as(db, "authenticated", STAFF.first, () => db.query(
    "select public.telegram_crm_action(910001, 'order', $1, 'claim', null)", [order.number])), /permission denied/, "staff bot rpc");
  const updateEvents = await one(db, "select count(*)::int c from public.crm_notification_log where kind in ('order_update', 'lead_update')");
  assert.ok(updateEvents.c >= 4, "CRM actions enqueue Telegram card updates");

  console.log(JSON.stringify({ status: "ok", suite: "telegram-bot-db", scenarios: 8 }));
}
