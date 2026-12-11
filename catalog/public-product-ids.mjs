// Products visible on the public storefront. Keep this list deliberately small:
// scoped catalogue RPCs accept at most 96 product IDs per request.
//
// Add a legacy product ID here when that item is ready to be opened publicly.
export const PUBLIC_PRODUCT_IDS = Object.freeze([]);

// Entire public brands. Their published products are opened without exposing
// the rest of the catalogue or changing the canonical data in Supabase.
export const PUBLIC_BRAND_IDS = Object.freeze(["ecosoft", "termojet"]);
