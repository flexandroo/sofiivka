(function () {
  "use strict";

  // Sale units are explicit catalogue data. A pipe name, coil length or pack
  // quantity never changes what one unit of the displayed price buys.
  function code(productOrUnit) {
    const value = typeof productOrUnit === "string" ? productOrUnit
      : productOrUnit?.pricing?.unit ?? productOrUnit?.saleUnit ?? productOrUnit?.sale_unit;
    return value === "m" || value === "m2" ? value : "piece";
  }
  const labels = { piece: "шт.", m: "м", m2: "м²" };
  const label = productOrUnit => labels[code(productOrUnit)];
  const suffix = productOrUnit => code(productOrUnit) === "piece" ? "" : "/" + label(productOrUnit);
  const price = (amount, productOrUnit, money) => `${money(amount)}${suffix(productOrUnit)}`;
  const quantityLabel = (quantity, productOrUnit) => `${quantity} ${label(productOrUnit)}`;
  const wholeQuantity = (value, maximum = 999) => Math.min(maximum, Math.max(1, Math.round(Number(value) || 1)));
  function basket(lines) {
    const units = new Set(lines.map(line => code(line.product)));
    const mixed = units.size > 1;
    const count = mixed ? lines.length : lines.reduce((sum, line) => sum + Number(line.quantity || 0), 0);
    return Object.freeze({ count, positions: lines.length, mixed, label: `${count} ${mixed ? "поз." : label(lines[0]?.product)}` });
  }

  // A price request badge is an opt-in label. A later numeric price takes precedence.
  const requestLabel = product => product?.pricing?.priceStatus === "on_request"
    && product.badges?.includes("Ціна за запитом") ? "Ціна за запитом" : "";
  const units = Object.freeze({ code, label, suffix, price, requestLabel, quantityLabel, wholeQuantity, basket });
  if (typeof module !== "undefined" && module.exports) module.exports = units;
  if (typeof window !== "undefined") window.sofievkaSalesUnits = units;
})();
