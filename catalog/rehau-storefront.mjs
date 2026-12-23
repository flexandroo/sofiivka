// Keep in sync with the REHAU rules in the storefront migration. Unit UP
// balancing valves and individual HKV-D components remain available.
export function isRehauAssembly(product) {
  return product?.brandId === "rehau" && product.primaryCategoryId === "distribution-manifolds"
    && /^Колекторний вузол (?:REHAU RAUTHERM Unit |.*[ву] зборі)/iu.test(product.title || "");
}

const categoryRank = new Map([
  ["water-heating-pipes", 1],
  ["pipe-fittings", 2],
  ["heating-fittings", 2],
  ["distribution-manifolds", 3],
  ["underfloor-heating", 4],
  ["manifold-cabinets", 6],
  ["district-heating-pipes", 7],
  ["district-heating-components", 8]
]);

export function rehauRank(product) {
  // HLV heating manifolds and HKV floor circuits share one category.
  const group = product.primaryCategoryId === "distribution-manifolds" && /HKV|RAUTHERM|підлог/iu.test(product.title)
    ? 5 : categoryRank.get(product.primaryCategoryId) ?? 9;
  const diameter = String(product.normalizedAttributes?.pipeDiameterMm ?? "");
  return [group, group === 1 && /^\d+(?:\.\d+)?$/.test(diameter) ? Number(diameter) : Infinity];
}
