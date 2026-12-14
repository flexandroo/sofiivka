// Products visible on the public storefront. Keep this list deliberately small:
// scoped catalogue RPCs accept at most 96 product IDs per request.
//
// Add a legacy product ID here when that item is ready to be opened publicly.
export const PUBLIC_PRODUCT_IDS = Object.freeze([]);

// Entire public brands. Their published products are opened without exposing
// the rest of the catalogue or changing the canonical data in Supabase.
export const PUBLIC_BRAND_IDS = Object.freeze(["ecosoft", "termojet"]);

// Selected catalogue categories for brands that are not ready to be opened in
// full. Keep these scopes explicit: new accessories or spare parts must remain
// private until they are deliberately reviewed and added here.
export const PUBLIC_BRAND_CATEGORY_SCOPES = Object.freeze([
  Object.freeze({ brandId: "altep", categoryIds: Object.freeze(["heat-accumulators", "heat-generators", "pellet-boilers", "solid-fuel-boilers"]) }),
  Object.freeze({ brandId: "baxi", categoryIds: Object.freeze(["air-conditioners", "gas-boilers", "heat-pumps", "hot-water-tanks", "solar-thermal"]) }),
  Object.freeze({ brandId: "buderus", categoryIds: Object.freeze(["gas-boilers", "heat-accumulators", "heat-pumps", "hot-water-tanks", "solar-thermal"]) }),
  Object.freeze({ brandId: "feniks", categoryIds: Object.freeze(["heat-accumulators", "pellet-boilers", "pellet-burners", "solid-fuel-boilers"]) }),
  Object.freeze({ brandId: "focus", categoryIds: Object.freeze(["misting-systems", "pellet-boilers", "pellet-burners", "solid-fuel-boilers", "steam-generators"]) }),
  Object.freeze({ brandId: "grundfos", categoryIds: Object.freeze(["dhw-circulation-pumps", "drainage-pumps", "pressure-boosting", "sewage-lifting-units", "sewage-pumps", "surface-pumps", "system-circulation-pumps"]) }),
  Object.freeze({ brandId: "wilo", categoryIds: Object.freeze(["borehole-pumps", "dhw-circulation-pumps", "drainage-pumps", "multistage-pumps", "pressure-boosting", "sewage-lifting-units", "sewage-pumps", "surface-pumps", "system-circulation-pumps"]) })
]);
