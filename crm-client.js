/* Storefront → CRM submissions.
 * Uses only the browser-safe publishable key and two public RPCs:
 *   crm_submit_order, crm_submit_lead.
 * A signed-in customer's order is sent with their access token (customer-account.js) so it lands in the
 * account history; if that token is rejected the order is sent anonymously instead of failing.
 * The server recalculates prices and validates everything; the browser sends ids and quantities only. */
(function () {
  "use strict";

  const config = window.SOFIEVKA_CATALOG_CONFIG;
  const supabase = config && config.supabase && config.supabase.url ? config.supabase : null;
  const withAttribution = payload => {
    const utm = window.sofievkaSiteSettings?.attribution?.();
    return utm ? { ...payload, utm } : payload;
  };

  class CrmSubmitError extends Error {
    constructor(message, code) {
      super(message);
      this.name = "CrmSubmitError";
      this.code = code || "submit_error";
    }
  }

  async function call(name, payload, accessToken) {
    if (!supabase || !supabase.url || !supabase.publishableKey) {
      throw new CrmSubmitError("Онлайн-відправлення зараз недоступне. Зателефонуйте нам, будь ласка.", "unavailable");
    }
    let response;
    try {
      response = await fetch(`${supabase.url}/rest/v1/rpc/${name}`, {
        method: "POST",
        headers: {
          apikey: supabase.publishableKey,
          Authorization: `Bearer ${accessToken || supabase.publishableKey}`,
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify({ payload }),
        signal: AbortSignal.timeout(20000)
      });
    } catch {
      throw new CrmSubmitError("Немає з’єднання. Перевірте інтернет і спробуйте ще раз.", "network");
    }
    // A rejected customer token (expired, signed out elsewhere) never blocks checkout: the request did not run.
    if (accessToken && response.status === 401) return call(name, payload, null);
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      // Validation messages from the database are written for customers (Ukrainian, no internals).
      const known = body && ["22023", "54000"].includes(body.code);
      throw new CrmSubmitError(known ? body.message : "Не вдалося надіслати. Спробуйте ще раз або зателефонуйте нам.", body && body.code);
    }
    return body;
  }

  window.sofievkaCrm = Object.freeze({
    available: Boolean(supabase),
    CrmSubmitError,
    submitOrder: async payload => {
      const account = window.sofievkaAccount;
      const accessToken = account && account.currentUser() ? await account.getFreshAccessToken().catch(() => null) : null;
      const result = await call("crm_submit_order", withAttribution(payload), accessToken);
      // A promo code the server no longer accepts comes back as { accepted:false, promoError }: no order was created.
      if (result && result.accepted === false) {
        throw new CrmSubmitError(result.promoError || "Не вдалося надіслати. Спробуйте ще раз або зателефонуйте нам.", result.promoError ? "promo" : "submit_error");
      }
      return result;
    },
    submitLead: async payload => {
      const result = await call("crm_submit_lead", withAttribution(payload));
      if (result?.number) window.sofievkaSiteSettings?.trackLead?.(payload.type || "contact");
      return result;
    },
    // { code, items:[{id, quantity}] } → { available, valid, code, kind, value, discount, itemsTotal, message };
    // an empty code only asks whether the shop has active promo codes.
    checkPromo: payload => call("crm_check_promo_code", payload),
    // "КОД 10 примітка" → { code, quantity, note }; one position per line.
    parseSpecLines(text) {
      return String(text || "").split(/\r?\n/).map(line => line.trim()).filter(Boolean).slice(0, 200).map(line => {
        // Basket and spreadsheet rows can contain spaces in a SKU.
        const columns = line.split("\t").map(column => column.trim());
        if (columns.length >= 2 && columns[0] && /^\d{1,6}$/.test(columns[1])) {
          return { code: columns[0].slice(0, 120), quantity: Number(columns[1]), note: columns.slice(2).join(" ").slice(0, 240) || null };
        }
        const match = line.match(/^(\S+)(?:\s+[x×*]?\s*(\d{1,6})(?:\s*(?:шт\.?|pcs)?)?)?(?:\s+(.*))?$/i);
        if (!match) return { code: line.slice(0, 120), quantity: null, note: null };
        return { code: match[1].slice(0, 120), quantity: match[2] ? Number(match[2]) : null, note: match[3] ? match[3].slice(0, 240) : null };
      });
    }
  });

  // Browser messages for empty or malformed fields follow the browser language ("Please fill out this
  // field"); the shop's own forms answer in Ukrainian. Messages a form sets itself (phone, password) stay.
  const fieldMessage = field => {
    const validity = field.validity;
    if (validity.customError) return null;
    if (validity.valueMissing) {
      if (field.type === "checkbox") return "Позначте це поле, щоб продовжити.";
      if (field.type === "radio" || field.tagName === "SELECT") return "Оберіть один із варіантів.";
      if (field.type === "email") return "Вкажіть email.";
      return "Заповніть це поле.";
    }
    if (validity.typeMismatch && field.type === "email") return "Вкажіть email у форматі name@example.com.";
    if (validity.tooShort) return `Щонайменше ${field.minLength} символів.`;
    if (validity.patternMismatch) return field.title || "Перевірте формат значення.";
    return null;
  };
  document.addEventListener("invalid", event => {
    const field = event.target;
    if (!(field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement || field instanceof HTMLSelectElement)) return;
    const message = fieldMessage(field);
    if (!message) return;
    field.setCustomValidity(message);
    // The message is cleared on the next edit so the browser re-checks the new value.
    field.addEventListener("input", () => field.setCustomValidity(""), { once: true });
    field.addEventListener("change", () => field.setCustomValidity(""), { once: true });
  }, true);
})();
