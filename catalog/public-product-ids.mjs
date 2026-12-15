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
  Object.freeze({ brandId: "general-fittings", categoryIds: Object.freeze(["pipe-fittings", "shutoff-valves"]) }),
  Object.freeze({ brandId: "grundfos", categoryIds: Object.freeze(["dhw-circulation-pumps", "drainage-pumps", "pressure-boosting", "sewage-lifting-units", "sewage-pumps", "surface-pumps", "system-circulation-pumps"]) }),
  Object.freeze({ brandId: "hunter", categoryIds: Object.freeze(["irrigation-spray-bodies", "irrigation-spray-nozzles", "irrigation-sports", "irrigation-mp-nozzles", "irrigation-rotors", "irrigation-sensors", "irrigation-control-accessories", "irrigation-controllers", "irrigation-remotes", "irrigation-valves", "irrigation-drip"]) }),
  Object.freeze({ brandId: "oxi", categoryIds: Object.freeze(["pellet-burners"]) }),
  Object.freeze({ brandId: "rehau", categoryIds: Object.freeze(["leak-protection", "shutoff-valves", "water-heating-pipes", "pipe-fittings", "internal-sewer-pipes", "internal-sewer-fittings", "drainage-pipes", "external-sewer-pipes", "external-sewer-fittings", "stormwater-infiltration-components", "inspection-chambers", "ventilation-components", "ventilation-ducts", "heating-sensors-modules", "zone-control", "room-thermostats", "geothermal-systems", "manifold-cabinets", "pump-groups", "distribution-manifolds", "heating-fittings", "district-heating-components", "underfloor-heating", "district-heating-pipes"]) }),
  Object.freeze({ brandId: "tech", categoryIds: Object.freeze(["uv-disinfection", "heating-sensors-modules", "zone-control", "room-thermostats", "heating-controllers", "smart-sensors", "smart-shutters", "smart-climate", "smart-lighting", "smart-relays", "smart-home-hubs"]) }),
  Object.freeze({ brandId: "tekk", categoryIds: Object.freeze(["pump-automation", "pressure-tanks", "pool-pumps-filtration", "pressure-boosting", "surface-pumps", "borehole-pumps", "drainage-pumps", "sewage-pumps", "system-circulation-pumps"]) }),
  Object.freeze({ brandId: "tervix", categoryIds: Object.freeze(["leak-protection"]) }),
  Object.freeze({ brandId: "tweetop", categoryIds: Object.freeze(["water-heating-pipes", "pipe-fittings"]) }),
  Object.freeze({ brandId: "valrom", categoryIds: Object.freeze(["internal-sewer-pipes", "internal-sewer-fittings", "drainage-pipes", "external-sewer-pipes", "external-sewer-fittings", "inspection-chambers", "sewage-pumps", "sewage-lifting-units", "wastewater-treatment"]) }),
  Object.freeze({ brandId: "wilo", categoryIds: Object.freeze(["borehole-pumps", "dhw-circulation-pumps", "drainage-pumps", "multistage-pumps", "pressure-boosting", "sewage-lifting-units", "sewage-pumps", "surface-pumps", "system-circulation-pumps"]) })
]);
