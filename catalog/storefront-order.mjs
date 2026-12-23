import { rehauRank } from "./rehau-storefront.mjs";

// Match _catalog_products_v2 when the database and the public selection differ.
const boilerCategories = new Set(["gas-boilers", "solid-fuel-boilers", "pellet-boilers", "pellet-burners"]);
const boilerBrands = new Set(["altep", "baxi", "buderus", "feniks", "focus"]);
const only = (ids, allowed) => ids?.length && ids.every(id => allowed.has(id));

function boilerRank(product) {
  const category = product.primaryCategoryId;
  if (!boilerCategories.has(category)) return [Infinity];
  const { heatOutputKw, productType, type } = product.normalizedAttributes || {};
  let group = 1;
  if (category === "pellet-burners") group = 4;
  else if (category === "pellet-boilers") group = 3;
  else if (category === "gas-boilers" && /^Промисловий/.test(productType)) group = 2;
  else if (category === "gas-boilers" && /^Традиційний/.test(type)) group = 0;

  // Some burners specify their power only in a kW suffix. Never parse model numbers.
  let power = heatOutputKw;
  if (category === "pellet-burners" && !Number.isFinite(power)) {
    const suffix = product.title?.match(/\s([0-9]+(?:[.,][0-9]+)?)\s*кВт$/);
    if (suffix) power = Number(suffix[1].replace(",", "."));
  }
  const { amount, priceStatus } = product.pricing || {};
  return [group, Number.isFinite(power) ? power : Infinity, priceStatus === "known" && amount > 0 ? amount : Infinity];
}

// Operates on a fresh filtered array, before slicing off the requested page.
export function sortStorefrontProducts(products, query) {
  const { scopeCategory, scopeBrand, categoryIds, brandIds, productIds, sort = "default" } = query;
  if (sort !== "default" || productIds?.length) return products;
  let rank;
  if (scopeBrand === "rehau" || (brandIds?.length === 1 && brandIds[0] === "rehau")) rank = rehauRank;
  else if (scopeCategory === "heat-generation" || boilerCategories.has(scopeCategory) || only(categoryIds, boilerCategories)
    || boilerBrands.has(scopeBrand) || only(brandIds, boilerBrands)) rank = boilerRank;
  else return products;

  const keys = new Map(products.map(product => [product, rank(product)]));
  return products.sort((a, b) => {
    const left = keys.get(a), right = keys.get(b);
    for (let i = 0; i < left.length; i++) {
      if (left[i] !== right[i]) return left[i] - right[i];
    }
    return 0;
  });
}
