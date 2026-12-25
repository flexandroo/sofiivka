// Google Product Taxonomy, numeric identifiers checked 25.12.2026.
// https://www.google.com/basepages/producttype/taxonomy-with-ids.en-US.txt
// product_type retains the shop hierarchy. Unknown categories are left to Google.
const categoryIds = new Map(Object.entries({
  "reverse-osmosis": 2055,               // In-Line Water Filters
  "flow-filters": 2055,
  "mechanical-treatment": 2055,
  "chlorine-odor-removal": 2055,
  "water-softening": 1952,               // Water Softeners
  "complex-treatment": 2273,             // Water Dispensing & Filtration
  "mainline-cartridges": 2063,           // Water Filter Cartridges
  "heating-sensors-modules": 1519,       // HVAC Controls
  "zone-control": 1519,
  "heating-controllers": 1519,
  "room-thermostats": 1897,              // Thermostats
  "pellet-boilers": 3082,                // Furnaces & Boilers
  "solid-fuel-boilers": 3082,
  "gas-boilers": 3082,
  "pellet-burners": 6773,                // Furnace & Boiler Accessories
  "water-heating-pipes": 2216,           // Plumbing Pipes
  "pipe-fittings": 1810,                 // Plumbing Fittings & Supports
  "manifolds-with-hydraulic-separator": 1810,
  "distribution-manifolds": 1810,
  "hydraulic-separators": 499873,        // Heating, Ventilation & Air Conditioning
  "pump-groups": 499873,                 // Includes mixing modules without a pump
  "pressure-tanks": 133,                 // Plumbing
  "dhw-circulation-pumps": 500096,       // Hardware Pumps
  "system-circulation-pumps": 500096,
  "surface-pumps": 500101,               // Utility Pumps
  "sewage-lifting-units": 500102,        // Sump, Sewage & Effluent Pumps
  "sewage-pumps": 500102,
  "drainage-pumps": 500102,
  "pressure-boosting": 500097,           // Sprinkler, Booster & Irrigation System Pumps
  "borehole-pumps": 500100               // Well Pumps & Systems
}));

// Several shop sections combine different kinds of products. Use the product's
// actual role to distinguish accessories from complete systems within the section.
export function merchantCategory({ primaryCategoryId, title = "" }) {
  switch (primaryCategoryId) {
    case "drinking-system-cartridges":
      return /картридж/iu.test(title) ? 2063 : 2171; // Water Filtration Accessories
    case "mainline-filters-housings":
      if (/колба/iu.test(title)) return 2406; // Water Filter Housings
      if (/картридж/iu.test(title)) return 2063;
      if (/наповнювач/iu.test(title)) return 2171;
      return 2055;
    case "filter-media":
      return /таблетована сіль/iu.test(title) ? 5646 : 2171;
    case "pool-pumps-filtration":
      if (/фільтрувальна станція/iu.test(title)) return 2981; // Pool & Spa Filters
      if (/насос/iu.test(title)) return 500098; // Pool, Fountain & Pond Pumps
      break;
    case "pump-accessories":
      if (/кабель живлення/iu.test(title)) return 1763; // System & Power Cables
      break;
    case "pump-automation":
      if (/^автоматика насосів TEKK HAUS (?:EPC-|PS-)/iu.test(title)) return 2611; // Plumbing Regulators
      break;
    case "air-dirt-separators":
      return /повітровідвідник/iu.test(title) ? 2466 : 499873;
    case "heating-valves":
      if (/привід/iu.test(title)) return 1519;
      if (/клапан|кран/iu.test(title)) return 2466; // Plumbing Valves
      break;
    case "heating-fittings":
      if (/муфта/iu.test(title)) return 2359; // Pipe Connectors
      if (/перехід/iu.test(title)) return 2710; // Pipe Adapters & Bushings
      return 1810;
    case "underfloor-heating":
      if (/^труба /iu.test(title)) return 2216;
      if (/^скоба до такера/iu.test(title)) return 2380; // Industrial Staples
      if (/^такер /iu.test(title)) return 1206; // Nailers & Staplers
      if (/кранів/iu.test(title)) return 2466;
      if (/^євроконус/iu.test(title)) return 2359;
      if (/^колектор/iu.test(title)) return 1810;
      if (/фольгована плівка/iu.test(title)) return 122; // Insulation
      return 499873;
    case "branded-heating-accessories":
      if (/кріплення радіаторів/iu.test(title)) return 7110; // Heating Radiator Accessories
      if (/активний анод/iu.test(title)) return 2310; // Anode Rods
      if (/комплект переходів/iu.test(title)) return 2710;
      if (/кріплення .*для баків/iu.test(title)) return 1810;
      if (/теплового насоса|для сепаратора/iu.test(title)) return 499873;
      break;
    default:
      return categoryIds.get(primaryCategoryId);
  }
}
