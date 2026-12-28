// Products visible on the public storefront. Keep this list deliberately small:
// scoped catalogue RPCs accept at most 96 product IDs per request.
//
// Individually reviewed items, in storefrontScope order. Keep other items
// in these categories private until they are reviewed.
export const PUBLIC_PRODUCT_IDS = Object.freeze([
  "rehau-j5beuuih0s0nb0hc2lbt7knr38", // 11055291008
  "rehau-oaqmbf9v2i86afofa7lh1i95d4", // 11055321008
  "rehau-i4bmd504ln584m13b2i79g8ii4", // 11055381008
  "rehau-vl8neohhjfutm49tld8b5rnb1o", // 11056231008
  "rehau-883g0d90vodjb7slgeqsfogsgc", // 11380331001
  "rehau-usp6hblmqtrfv6go2ti0kfdego", // 11380431001
  "rehau-rot88br009bmnn0g48d5dhb1v8", // 11380531001
  "rehau-t4l6qf5cpnrifv4cdtsttv8720", // 11380631001
  "rehau-gs7ko0g8d1f6ok8fbj7cu28s1k", // 11380731001
  "rehau-9ekbe7murk0rfrm7359qm08gs8", // 11380831001
  "rehau-09keh9i38amulhvnrd8p17pjh0", // 11380931001
  "rehau-7tttoc5o3bdungookq66cn0hfo", // 12052661001
  "rehau-rgoq96812b3n4kl7pquppo129o", // 12289501002
  "rehau-hi99607ht7g8e87005d90h8ggs", // 12391011001
  "rehau-10br5eq0do05ptil4v4c8l6t90", // 12403631001
  "rehau-ng8ctt88elho3ku71rl7dk364k", // 12403731001
  "rehau-op8rkm1ofabha720t31s353cjs", // 12403931001
  "rehau-irr6lsc58e26a1sdjr3ro15hes", // 12404031001
  "rehau-1rkou00lbll7dj54aqahjpv874", // 12407771001
  "rehau-mp9opvbj7bbfmf5nhk0sc0bn6g", // 12572491002
  "rehau-0s0lgi2p4plai7prmerpts9o2o", // 12584081002
  "rehau-mmj9foppdsbdts7n2tgjgm4ag4", // 12587981002
  "rehau-9rp4cb85tl74n86tpll32hmq98", // 12611531001
  "rehau-ief4pd8is4vcp75cv0t9jtdqbg", // 12686741001
  "buderus-7738110073", // 7738110073
  "buderus-7738110123", // 7738110123
  "buderus-7738110125", // 7738110125
  "buderus-7738110139", // 7738110139
  "buderus-logamatic-rc100", // buderus-logamatic-rc100
  "focus-бпл0-4", // БПЛ0.4
  "focus-бпл0-6", // БПЛ0.6
  "focus-бпл1-0", // БПЛ1.0
  "focus-бпл1-7", // БПЛ1.7
  "focus-г2-бпл", // Г2(БПЛ)
  "focus-рб", // РБ
  "focus-ш17-90", // Ш17-90
  "general-fittings-ac0080h160000h", // AC0080H160000H
  "hunter-flex-sg", // FLEX-SG
  "hunter-hsbe-050", // HSBE-050
  "hunter-hsbe-075", // HSBE-075
  "hunter-sj-706", // SJ-706
  "hunter-172000", // 172000
  "hunter-mptool", // MPTOOL
  "focus-econet", // EcoNet
  // Controllers with a separate 1C article. Keep the unreviewed series private.
  "buderus-7736602036",
  "buderus-7736602047",
  "buderus-7738111127",
  "buderus-7738111128",
  "buderus-7747011956",
  "buderus-7747301952",
]);

// Entire public brands. Their published products are opened without exposing
// the rest of the catalogue or changing the canonical data in Supabase.
export const PUBLIC_BRAND_IDS = Object.freeze(["ecosoft", "termojet"]);

// Selected catalogue categories for brands that are not ready to be opened in
// full. Keep these scopes explicit: new accessories or spare parts must remain
// private until they are deliberately reviewed and added here.
export const PUBLIC_BRAND_CATEGORY_SCOPES = Object.freeze([
  Object.freeze({ brandId: "altep", categoryIds: Object.freeze(["heat-accumulators", "heat-generators", "pellet-boilers", "solid-fuel-boilers"]) }),
  Object.freeze({ brandId: "baxi", categoryIds: Object.freeze(["gas-boilers", "heat-pumps", "hot-water-tanks", "solar-thermal"]) }),
  Object.freeze({ brandId: "buderus", categoryIds: Object.freeze(["gas-boilers", "heat-accumulators", "heat-pumps", "hot-water-tanks", "solar-thermal",
    "boiler-hydraulic-nodes", "branded-heating-accessories", "distribution-manifolds", "flue-systems",
    "heating-sensors-modules", "heating-valves", "hydraulic-separators", "pressure-tanks", "pump-groups"]) }),
  Object.freeze({ brandId: "feniks", categoryIds: Object.freeze(["heat-accumulators", "pellet-boilers", "pellet-burners", "solid-fuel-boilers"]) }),
  Object.freeze({ brandId: "focus", categoryIds: Object.freeze(["pellet-boilers", "pellet-burners", "solid-fuel-boilers", "steam-generators"]) }),
  Object.freeze({ brandId: "general-fittings", categoryIds: Object.freeze(["pipe-fittings", "shutoff-valves"]) }),
  Object.freeze({ brandId: "grundfos", categoryIds: Object.freeze(["dhw-circulation-pumps", "drainage-pumps", "pressure-boosting", "sewage-lifting-units", "sewage-pumps", "surface-pumps", "system-circulation-pumps"]) }),
  Object.freeze({ brandId: "hunter", categoryIds: Object.freeze(["irrigation-spray-bodies", "irrigation-spray-nozzles", "irrigation-sports", "irrigation-mp-nozzles", "irrigation-rotors", "irrigation-sensors", "irrigation-control-accessories", "irrigation-controllers", "irrigation-remotes", "irrigation-valves", "irrigation-drip"]) }),
  Object.freeze({ brandId: "oxi", categoryIds: Object.freeze(["pellet-burners"]) }),
  Object.freeze({ brandId: "rehau", categoryIds: Object.freeze(["leak-protection", "shutoff-valves", "water-heating-pipes", "pipe-fittings", "internal-sewer-pipes", "internal-sewer-fittings", "drainage-pipes", "external-sewer-pipes", "external-sewer-fittings", "stormwater-infiltration-components", "inspection-chambers", "heating-sensors-modules", "zone-control", "room-thermostats", "manifold-cabinets", "pump-groups", "distribution-manifolds", "heating-fittings", "district-heating-components", "underfloor-heating", "district-heating-pipes"]) }),
  Object.freeze({ brandId: "tech", categoryIds: Object.freeze(["uv-disinfection", "heating-sensors-modules", "zone-control", "room-thermostats", "heating-controllers"]) }),
  Object.freeze({ brandId: "tekk", categoryIds: Object.freeze(["pump-automation", "pressure-tanks", "pool-pumps-filtration", "pressure-boosting", "surface-pumps", "borehole-pumps", "drainage-pumps", "sewage-pumps", "system-circulation-pumps"]) }),
  Object.freeze({ brandId: "tervix", categoryIds: Object.freeze(["leak-protection"]) }),
  Object.freeze({ brandId: "tweetop", categoryIds: Object.freeze(["water-heating-pipes", "pipe-fittings"]) }),
  Object.freeze({ brandId: "valrom", categoryIds: Object.freeze(["internal-sewer-pipes", "internal-sewer-fittings", "drainage-pipes", "external-sewer-pipes", "external-sewer-fittings", "inspection-chambers", "sewage-pumps", "sewage-lifting-units", "wastewater-treatment"]) }),
  Object.freeze({ brandId: "wilo", categoryIds: Object.freeze(["borehole-pumps", "dhw-circulation-pumps", "drainage-pumps", "multistage-pumps", "pressure-boosting", "sewage-lifting-units", "sewage-pumps", "surface-pumps", "system-circulation-pumps"]) })
]);
