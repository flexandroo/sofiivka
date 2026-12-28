// A category can also contain older, unrelated cards. Only these reviewed
// articles from the 1C export belong in the public selection.
export const REVIEWED_1C_GROUPS = Object.freeze([
  ["altep", "pellet-burners", [
    "altep-pellet-burner-50", "altep-pellet-burner-80",
  ]],
  ["baxi", "flue-systems", [
    "baxi-710268901", "baxi-710682001", "baxi-710682101", "baxi-71071520",
    "baxi-710715601", "baxi-710716401", "baxi-710716801", "baxi-71403641",
    "baxi-71403661", "baxi-71403671", "baxi-71403731", "baxi-714094610",
    "baxi-71411971", "baxi-71413571", "baxi-714135812", "baxi-714136210",
    "baxi-770081101", "baxi-khg714059714", "baxi-khg714088711", "baxi-khg714101710",
    "baxi-khg71401041", "baxi-khg714018010", "baxi-khg714059211", "baxi-khg714059410",
    "baxi-khg714059514", "baxi-khg714059813", "baxi-khg714059910", "baxi-khg714061512",
    "baxi-khg714088510", "baxi-khg714088610", "baxi-khg714088810", "baxi-khg714088910",
    "baxi-khg714089010", "baxi-khg71409351", "baxi-khg714093910", "baxi-khg714094410",
    "baxi-khg714099710", "baxi-khg714100010", "baxi-khg714101410", "baxi-khg714101510",
    "baxi-khg714101810", "baxi-khg714101910", "baxi-khg714103910", "baxi-khg714119810",
    "baxi-khw714096910", "baxi-kug714133311", "baxi-kug714133810", "baxi-jlg18120",
    "baxi-ck01-71-mt7-00-02", "baxi-se-00-15-s", "baxi-se-00-21-s", "baxi-se-00-22-s",
    "baxi-71-mt7-00-05",
  ]],
  ["baxi", "room-thermostats", [
    "baxi-710433601",
  ]],
  ["baxi", "heating-sensors-modules", [
    "baxi-710440804", "baxi-710487302", "baxi-710503701", "baxi-khg714062111",
    "baxi-khg714078810", "baxi-khg714061911", "baxi-khg714076810", "baxi-khg714078013",
    "baxi-khg714078410", "baxi-khg714078910", "baxi-khg714079010", "baxi-khw714087410",
    "baxi-4300200051", "baxi-5663770", "baxi-60553", "baxi-710046200",
    "baxi-8434260", "baxi-8434820", "baxi-8435500",
  ]],
  ["baxi", "pressure-tanks", [
    "baxi-710583802", "baxi-5671070",
  ]],
  ["baxi", "boiler-hydraulic-nodes", [
    "baxi-710678301", "baxi-ksl714110510",
  ]],
  ["baxi", "branded-heating-accessories", [
    "baxi-714125610", "baxi-khg714135410", "baxi-10706", "baxi-10707",
    "baxi-10755", "baxi-11100000039", "baxi-11100000102", "baxi-31004100",
    "baxi-4300200088", "baxi-446133398", "baxi-4500100029", "baxi-4500100030",
    "baxi-4500300007", "baxi-5112510", "baxi-5203930", "baxi-5403130",
    "baxi-5405320", "baxi-5405330", "baxi-5405960", "baxi-5409580",
    "baxi-5653610", "baxi-5657840", "baxi-5676960", "baxi-5670730",
    "baxi-5691540", "baxi-5702460", "baxi-606930", "baxi-609570",
    "baxi-616160", "baxi-616170", "baxi-618470", "baxi-710045500",
    "baxi-710046300", "baxi-710046600", "baxi-710047100", "baxi-710048300",
    "baxi-710048500", "baxi-766208100", "baxi-8419060", "baxi-8422570",
    "baxi-8620300", "baxi-8630390", "baxi-9950760", "baxi-9950600",
  ]],
  ["baxi", "heating-controllers", [
    "baxi-khg714078111", "baxi-khg714078212",
  ]],
  ["baxi", "heating-valves", [
    "baxi-khg714106610", "baxi-710047300",
  ]],
  ["baxi", "boiler-fans", [
    "baxi-4300100019", "baxi-5663810",
  ]],
  ["hunter", "irrigation-installation", [
    "hunter-606800", "hunter-458200",
  ]],
].map(([brand, category, ids]) => Object.freeze([brand, category, Object.freeze(ids)])));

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
  ...REVIEWED_1C_GROUPS.flatMap(([, , ids]) => ids),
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
  Object.freeze({ brandId: "valrom", categoryIds: Object.freeze(["internal-sewer-pipes", "internal-sewer-fittings", "drainage-pipes", "external-sewer-pipes", "external-sewer-fittings", "inspection-chambers", "sewage-pumps", "sewage-lifting-units", "wastewater-treatment", "pipe-fittings", "water-heating-pipes"]) }),
  Object.freeze({ brandId: "wilo", categoryIds: Object.freeze(["borehole-pumps", "dhw-circulation-pumps", "drainage-pumps", "multistage-pumps", "pressure-boosting", "sewage-lifting-units", "sewage-pumps", "surface-pumps", "system-circulation-pumps"]) }),
  Object.freeze({ brandId: "alfa-che", categoryIds: Object.freeze(["pipe-fittings", "water-heating-pipes"]) }),
  Object.freeze({ brandId: "bonomi", categoryIds: Object.freeze(["shutoff-valves"]) }),
  Object.freeze({ brandId: "hakan-plastik", categoryIds: Object.freeze(["distribution-manifolds", "pipe-fittings", "pipe-installation-components", "shutoff-valves", "water-heating-pipes"]) }),
  Object.freeze({ brandId: "htk-technology", categoryIds: Object.freeze(["pipe-fittings"]) }),
  Object.freeze({ brandId: "profactor", categoryIds: Object.freeze(["mechanical-treatment", "pipe-fittings", "shutoff-valves"]) }),
  Object.freeze({ brandId: "raftec", categoryIds: Object.freeze(["distribution-manifolds", "heating-valves", "mainline-filters-housings", "mechanical-treatment", "shutoff-valves"]) }),
  Object.freeze({ brandId: "rifeng", categoryIds: Object.freeze(["pipe-fittings", "pipe-installation-tools", "water-heating-pipes"]) }),
  Object.freeze({ brandId: "sanha", categoryIds: Object.freeze(["pipe-fittings"]) }),
]);
