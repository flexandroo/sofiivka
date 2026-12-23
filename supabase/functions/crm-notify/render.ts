export type EntityType = "order" | "lead";

export type CrmSummary = {
  entityType: EntityType; number: number; status: string; type?: string;
  contactName?: string; contactPhone?: string; contactEmail?: string; company?: string;
  subject?: string; message?: string; specLines?: Array<Record<string, unknown>>;
  deliveryMethod?: string; deliveryCity?: string; deliveryPoint?: string; paymentMethod?: string;
  customerComment?: string; itemsCount?: number; itemsTotal?: number; discountAmount?: number;
  hasUnpricedItems?: boolean; assignedTo?: string | null; assignedName?: string | null;
  items?: Array<Record<string, unknown>>;
};

export const LEAD_TYPE: Record<string, string> = { contact: "Звернення", partner_spec: "Специфікація", callback: "Зворотний дзвінок" };
export const ORDER_STATUS: Record<string, string> = {
  new: "Нове", confirmed: "Підтверджено", processing: "Комплектується",
  shipped: "Відправлено", completed: "Виконано", cancelled: "Скасовано"
};
export const LEAD_STATUS: Record<string, string> = {
  new: "Нове", in_progress: "В роботі", done: "Опрацьовано", cancelled: "Скасовано", spam: "Спам"
};
export const PAYMENT: Record<string, string> = {
  after_confirmation: "Після підтвердження менеджером", cash_on_pickup: "Готівкою при отриманні",
  cash_on_delivery: "Післяплата", bank_transfer: "Оплата на рахунок", online: "Онлайн-оплата"
};

export function html(value: unknown) {
  return String(value ?? "").replace(/[&<>"]/g, character => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[character]!);
}
export function clip(value: unknown, max = 300) {
  const text = String(value ?? "").trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
export function money(value: unknown) {
  return `${new Intl.NumberFormat("uk-UA", { maximumFractionDigits: 2 }).format(Number(value || 0))} грн`;
}
export function subjectText(value: unknown, max = 90) {
  return clip(String(value ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " "), max);
}
export function entityUrl(summary: CrmSummary, base: string) {
  return `${base}/admin/${summary.entityType === "order" ? "orders" : "leads"}/${summary.number}`;
}

function orderItems(summary: CrmSummary, limit: number) {
  const items = Array.isArray(summary.items) ? summary.items : [];
  if (!items.length) return "";
  const visible = items.slice(0, limit).map((item, index) => {
    const code = clip(item.sku, 60);
    const quantity = Number(item.quantity || 0);
    const quantityLabel = `${quantity}${item.saleUnit === "m" ? " м" : ""}`;
    const unit = item.unitAmount === null || item.unitAmount === undefined ? "за запитом" : money(item.unitAmount);
    const total = item.lineTotal === null || item.lineTotal === undefined ? "за запитом" : money(item.lineTotal);
    return `${index + 1}. <b>${html(clip(item.title, 120))}</b>\n   ${code ? `Код: ${html(code)} · ` : ""}${quantityLabel} × ${html(unit)} = ${html(total)}`;
  });
  if (items.length > visible.length) visible.push(`…ще ${items.length - visible.length} поз.`);
  return `<b>Товари</b>\n${visible.join("\n")}`;
}

function specification(summary: CrmSummary, limit: number) {
  const items = Array.isArray(summary.specLines) ? summary.specLines : [];
  if (!items.length) return "";
  const visible = items.slice(0, limit).map((item, index) => {
    const quantity = item.quantity ? ` · ${html(item.quantity)}` : "";
    const note = item.note ? ` · ${html(clip(item.note, 100))}` : "";
    return `${index + 1}. <b>${html(clip(item.code, 100))}</b>${quantity}${note}`;
  });
  if (items.length > visible.length) visible.push(`…ще ${items.length - visible.length} поз.`);
  return `<b>Специфікація</b>\n${visible.join("\n")}`;
}

export function waitLabel(createdAt: string) {
  const minutes = Math.floor((Date.now() - Date.parse(createdAt)) / 60000);
  if (!Number.isFinite(minutes) || minutes < 1) return "Щойно";
  if (minutes < 60) return minutes + " хв";
  if (minutes < 1440) return Math.floor(minutes / 60) + " год " + (minutes % 60) + " хв";
  return Math.floor(minutes / 1440) + " дн " + Math.floor(minutes % 1440 / 60) + " год";
}

// Keep the totals, payment, assignment and action link even for long lists.
// Count the visible text after HTML parsing and shorten only at whole line boundaries.
export function renderCard(summary: CrmSummary, base: string) {
  for (const count of [12, 10, 8, 6, 4, 2, 1]) {
    const text = renderLines(summary, base, count);
    if (text.replace(/<[^>]*>/g, "").replace(/&(amp|lt|gt|quot);/g, "_").length <= 4000) return text;
  }
  return renderLines({ ...summary, customerComment: "", message: clip(summary.message, 180) }, base, 1);
}

function renderLines(summary: CrmSummary, base: string, limit: number) {
  const status = summary.entityType === "order" ? ORDER_STATUS[summary.status] : LEAD_STATUS[summary.status];
  const assigned = summary.assignedName ? `👤 Відповідальний: <b>${html(clip(summary.assignedName, 160))}</b>` : "👤 Відповідальний: не призначено";
  if (summary.entityType === "order") {
    const total = Math.max(0, Number(summary.itemsTotal || 0) - Number(summary.discountAmount || 0));
    const delivery = summary.deliveryMethod === "pickup"
      ? `Самовивіз${summary.deliveryPoint ? ` — ${html(summary.deliveryPoint)}` : ""}`
      : `Перевізник${[summary.deliveryCity, summary.deliveryPoint].filter(Boolean).length ? ` — ${html([summary.deliveryCity, summary.deliveryPoint].filter(Boolean).join(", "))}` : ""}`;
    return [
      `<b>🛒 Замовлення №${html(summary.number)}</b>`, `Статус: <b>${html(status || summary.status)}</b>`, assigned, "",
      `${html(clip(summary.contactName, 160))}, ${html(summary.contactPhone)}${summary.contactEmail ? `, ${html(summary.contactEmail)}` : ""}`,
      `Доставка: ${delivery}`, `Оплата: ${html(PAYMENT[summary.paymentMethod || "after_confirmation"] || summary.paymentMethod)}`,
      summary.customerComment ? `Коментар клієнта: ${html(clip(summary.customerComment, 500))}` : "",
      "", orderItems(summary, limit), "",
      `Товарів: ${html(summary.itemsCount || 0)} · Разом: <b>${html(total ? money(total) : "ціна за запитом")}</b>${summary.hasUnpricedItems && total ? " + позиції за запитом" : ""}`,
      `<a href="${html(entityUrl(summary, base))}">Відкрити в адмінці</a>`
    ].filter((line, index, lines) => line !== "" || (index > 0 && lines[index - 1] !== "")).join("\n").trim();
  }
  return [
    `<b>📨 Заявка №${html(summary.number)}</b> · ${html(LEAD_TYPE[summary.type || ""] || summary.type)}`,
    `Статус: <b>${html(status || summary.status)}</b>`, assigned, "",
    `${html(clip(summary.contactName, 160))}, ${html(summary.contactPhone)}${summary.contactEmail ? `, ${html(summary.contactEmail)}` : ""}`,
    summary.company ? `Компанія: ${html(clip(summary.company, 200))}` : "",
    summary.subject ? `Тема: ${html(clip(summary.subject, 240))}` : "",
    summary.message ? `Повідомлення: ${html(clip(summary.message, 900))}` : "",
    specification(summary, limit), `<a href="${html(entityUrl(summary, base))}">Відкрити в адмінці</a>`
  ].filter(Boolean).join("\n");
}

export function actionKeyboard(summary: CrmSummary, base: string) {
  const code = summary.entityType === "order" ? "o" : "l";
  const rows: Array<Array<Record<string, string>>> = [];
  if (!summary.assignedTo && !["completed", "cancelled", "done", "spam"].includes(summary.status)) {
    rows.push([{ text: "🙋 Взяти в роботу", callback_data: `c:${code}:${summary.number}` }]);
  }
  if (summary.assignedTo && summary.entityType === "order") {
    const next: Record<string, Array<[string, string]>> = {
      new: [["✅ Підтвердити", "confirmed"], ["✖️ Скасувати", "cancelled"]],
      confirmed: [["📦 Комплектується", "processing"], ["✖️ Скасувати", "cancelled"]],
      processing: [["🚚 Відправлено", "shipped"], ["✅ Виконано", "completed"], ["✖️ Скасувати", "cancelled"]],
      shipped: [["✅ Виконано", "completed"], ["✖️ Скасувати", "cancelled"]]
    };
    const buttons = (next[summary.status] || []).map(([text, value]) => ({ text, callback_data: `s:${code}:${summary.number}:${value}` }));
    if (buttons.length) rows.push(buttons.slice(0, 2));
    if (buttons.length > 2) rows.push(buttons.slice(2));
  } else if (summary.assignedTo && summary.entityType === "lead" && !["done", "cancelled", "spam"].includes(summary.status)) {
    rows.push([
      { text: "✅ Виконано", callback_data: `s:${code}:${summary.number}:done` },
      { text: "✖️ Скасувати", callback_data: `s:${code}:${summary.number}:cancelled` }
    ]);
    rows.push([{ text: "🚫 Спам", callback_data: `s:${code}:${summary.number}:spam` }]);
  }
  rows.push([{ text: "💬 Додати коментар", callback_data: `n:${code}:${summary.number}` }]);
  rows.push([{ text: "Відкрити в адмінці ↗", url: entityUrl(summary, base) }]);
  return { inline_keyboard: rows };
}
