// A category can also contain older, unrelated cards. Only these reviewed
// articles from the 1C export belong in the public selection.
export const REVIEWED_1C_GROUPS = Object.freeze([
  ["altep", "pellet-burners", [
    "altep-pellet-burner-50", "altep-pellet-burner-80",
  ]],
  // BAXI price list, 28 Dec 2026. Rows 1–79 (four repeated codes), 148–155 and 161–175, excluding ECO 4S 24 i.
  ["baxi", "gas-boilers", [
    "baxi-luna-duo-tec-e-1-24", "baxi-luna-duo-tec-e-1-28", "baxi-luna-duo-tec-e-24", "baxi-luna-duo-tec-e-28",
    "baxi-luna-duo-tec-e-33", "baxi-duo-tec-compact-e-1-24", "baxi-duo-tec-compact-e-24", "baxi-duo-tec-compact-e-28",
    "baxi-luna-classic-24", "baxi-luna-classic-28", "baxi-luna-classic-1-24",
    "baxi-luna-duo-tec-e-40", "baxi-luna-duotec-mp-plus-1-130", "baxi-luna-duotec-mp-plus-1-150", "baxi-luna-duo-tec-mp-1-35",
    "baxi-luna-duo-tec-mp-1-50", "baxi-luna-duo-tec-mp-1-60", "baxi-luna-duo-tec-mp-1-70", "baxi-luna-duo-tec-mp-1-90",
    "baxi-luna-duo-tec-mp-1-99", "baxi-nuvola-duo-tec-16ga", "baxi-nuvola-duo-tec-24ga",
  ]],
  ["baxi", "flue-systems", [
    "baxi-710268901", "baxi-710682001", "baxi-710682101", "baxi-71071520",
    "baxi-710715601", "baxi-710716401", "baxi-710716801", "baxi-71403641",
    "baxi-71403661", "baxi-71403671", "baxi-71403731", "baxi-714094610",
    "baxi-71411971", "baxi-71413571", "baxi-714135812", "baxi-714136210",
    "baxi-770081101", "baxi-khg714059513", "baxi-khg714059714", "baxi-khg714088711",
    "baxi-khg714101710", "baxi-khg71401041", "baxi-khg714018010", "baxi-khg714059211",
    "baxi-khg714059410", "baxi-khg714059514", "baxi-khg714059611", "baxi-khg714059813",
    "baxi-khg714059910", "baxi-khg714061512", "baxi-khg714087710", "baxi-khg714088510",
    "baxi-khg714088610", "baxi-khg714088710", "baxi-khg714088810", "baxi-khg714088910",
    "baxi-khg714089010", "baxi-khg71409351", "baxi-khg714093910", "baxi-khg714094410",
    "baxi-khg714099710", "baxi-khg7140999100", "baxi-khg714100010", "baxi-khg714101410",
    "baxi-khg714101510", "baxi-khg714101810", "baxi-khg714101910", "baxi-khg714103910",
    "baxi-khg714119810", "baxi-khw714096910", "baxi-kug714133311", "baxi-kug714133610",
    "baxi-kug714133710", "baxi-kug714133810",
  ]],
  ["baxi", "room-thermostats", [
    "baxi-710433601",
  ]],
  ["baxi", "heating-sensors-modules", [
    "baxi-710440804", "baxi-710487302", "baxi-710503701", "baxi-khg714062111",
    "baxi-khg714078810", "baxi-khg714061911", "baxi-khg714076810", "baxi-khg714078013",
    "baxi-khg714078410", "baxi-khg714078910", "baxi-khg714079010", "baxi-khw714087410",
  ]],
  ["baxi", "pressure-tanks", [
    "baxi-710583802",
  ]],
  ["baxi", "boiler-hydraulic-nodes", [
    "baxi-710678301", "baxi-ksl714110510",
  ]],
  ["baxi", "branded-heating-accessories", [
    "baxi-714125610", "baxi-khg714135410",
  ]],
  ["baxi", "heating-controllers", [
    "baxi-khg714078111", "baxi-khg714078212",
  ]],
  ["baxi", "heating-valves", [
    "baxi-khg714106610",
  ]],
  ["hunter", "irrigation-installation", [
    "hunter-606800", "hunter-458200",
  ]],
  // Buderus, 28 Dec 2026. The 11 individual controller grants below remain in place.
  ["buderus", "heating-sensors-modules", [
    "buderus-0005991376", "buderus-0067900475", "buderus-7736602069", "buderus-7736602088",
    "buderus-7738111003", "buderus-8718598828", "buderus-8718598831", "buderus-8735100809",
    "buderus-8738810224", "buderus-8718590073",
  ]],
  ["buderus", "branded-heating-accessories", [
    "buderus-0003868354", "buderus-0083013628", "buderus-0083013632", "buderus-8718542449",
    "buderus-0007115120", "buderus-007079414", "buderus-82000900", "buderus-8718584072",
    "buderus-roznimne-ziednannia", "buderus-7739300331", "buderus-7738344954", "buderus-7738344968",
    "buderus-7719000763", "buderus-8718584556", "buderus-7736701876", "buderus-7736701912",
  ]],
  ["buderus", "heat-accumulators", [
    "buderus-7735500777", "buderus-7735500778", "buderus-7735501580", "buderus-7735501699",
  ]],
  ["buderus", "hot-water-tanks", [
    "buderus-7736502250", "buderus-7736502251", "buderus-7736502263", "buderus-7736502279",
    "buderus-8718541311", "buderus-logalux-su300-5", "buderus-logalux-su160-5", "buderus-8718543093",
    "buderus-8732925019",
  ]],
  ["buderus", "pressure-tanks", [
    "buderus-0080432044", "buderus-0080432076", "buderus-7738344603", "buderus-7747202341",
    "buderus-7747202343",
  ]],
  ["buderus", "flue-systems", [
    "buderus-7738112560", "buderus-7738112500", "buderus-7738112501", "buderus-7738112574",
    "buderus-7738112576", "buderus-7738112616", "buderus-7738112636", "buderus-7738112646",
    "buderus-7738112647", "buderus-7738112660", "buderus-7738112679", "buderus-7738112680",
    "buderus-7738112681", "buderus-7738112684", "buderus-7738112714", "buderus-7738112722",
    "buderus-7738112728", "buderus-7738113075", "buderus-7738113108", "buderus-7738113109",
    "buderus-7738113110", "buderus-7738113211", "buderus-fc-c60-500", "buderus-7738112717",
    "buderus-fc-ce80-45", "buderus-fc-ce80-87", "buderus-fc-s80-1000", "buderus-fc-s80-2000",
    "buderus-fc-s80-500", "buderus-fc-se80-45", "buderus-fc-se80-87", "buderus-fc-set110-b53",
    "buderus-fc-set60-c33x", "buderus-7738112697", "buderus-7738113095", "buderus-7738113099",
    "buderus-7738113100", "buderus-7738113106", "buderus-7738113142", "buderus-7738113201",
    "buderus-7738113205", "buderus-7738113208", "buderus-7738113223", "buderus-7747215365",
    "buderus-fc-s200-500",
  ]],
  ["buderus", "heating-valves", [
    "buderus-0085103220", "buderus-7735600273",
  ]],
  ["buderus", "gas-boilers", [
    "buderus-7736603045", "buderus-7736606317", "buderus-7736902963", "buderus-7736902865",
    "buderus-7736902867", "buderus-7736902869", "buderus-7736902871", "buderus-7736902874",
    "buderus-7736902876", "buderus-7736902878", "buderus-7736702392", "buderus-7736702393",
    "buderus-7736702394", "buderus-7736702395", "buderus-7736702396", "buderus-7736702397",
    "buderus-1722402001", "buderus-1722402002", "buderus-1722402003", "buderus-1722402005",
    "buderus-1722402006", "buderus-1722402007", "buderus-1722402008", "buderus-1722402009",
    "buderus-1722402010", "buderus-1722402011", "buderus-1722402012",
  ]],
  ["buderus", "solar-thermal", [
    "buderus-3301701001", "buderus-3301701002", "buderus-2201701001", "buderus-7735600050",
    "buderus-7736614796", "buderus-7736614798", "buderus-7736614799", "buderus-7736614801",
    "buderus-7736614802", "buderus-7736614805", "buderus-8718531031", "buderus-8718531032",
    "buderus-8718532816", "buderus-8718532817", "buderus-logasol-skt-1-0", "buderus-8718532900",
    "buderus-8718532903",
  ]],
  ["buderus", "boiler-hydraulic-nodes", [
    "buderus-0005354210", "buderus-0005584552", "buderus-0005584586", "buderus-0063012350",
    "buderus-0063013548",
  ]],
  ["buderus", "pump-groups", [
    "buderus-7736601159", "buderus-8718599200", "buderus-8718599201", "buderus-8732949361",
    "buderus-8732949362", "buderus-8732949363", "buderus-8732949364", "buderus-8732949365",
    "buderus-8732949366", "buderus-8732949367", "buderus-8732949368", "buderus-7736701867",
    "buderus-7736702215", "buderus-7736702216", "buderus-7736702217",
  ]],
  ["buderus", "distribution-manifolds", [
    "buderus-8718599377", "buderus-8718599382",
  ]],
  ["buderus", "hydraulic-separators", [
    "buderus-8718599386",
  ]],
  // FOCUS price list, 28 Dec 2026. EcoNet and seven hopper/auger items are already listed below.
  ["focus", "branded-heating-accessories", [
    "focus-komplekt-pidkliuchennia-4",
  ]],
  ["focus", "solid-fuel-boilers", [
    "focus-кпл150", "focus-kpl200", "focus-кпл300", "focus-tverdopalyvnyi-30",
    "focus-khh150-260", "focus-khh500-260", "focus-khh99-260", "focus-kmh200-260",
  ]],
  ["focus", "pellet-burners", [
    "focus-пг90",
  ]],
  ["focus", "pellet-boilers", [
    "focus-kpl30-17", "focus-kpl30-25", "focus-kpl30-50", "focus-kpl50-50",
    "focus-kpl65-50", "focus-kpl65-75", "focus-kpl65-90", "focus-kpl100-90",
    "focus-kpl100-120", "focus-kpl1000ap-1000-ph1000", "focus-kpl100ap-100-ph", "focus-kpl100ap-100-ph90",
    "focus-kpl150-150", "focus-kpl200-200", "focus-kpl300-300", "focus-kpl400-400-kt",
    "focus-kpl500-500-kt", "focus-kpl50ap-50-ph75", "focus-kpl80ap-80-ph90", "focus-мпл20-пг25",
    "focus-мпл90-пг90",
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
  Object.freeze({ brandId: "feniks", categoryIds: Object.freeze(["heat-accumulators", "pellet-boilers", "pellet-burners", "solid-fuel-boilers"]) }),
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
