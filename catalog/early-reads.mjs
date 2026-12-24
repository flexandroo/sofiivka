import { createSofievkaSupabasePublicClient } from "../lib/supabase-client.mjs";

// Start the same public reads while the larger storefront scripts download.
// A promise belongs to this document only and can be consumed exactly once.
export function warmClient(config, cached, path, client = createSofievkaSupabasePublicClient(config)) {
  const pending = new Map();
  const key = (name, args) => name + JSON.stringify(args);
  function start(name, args) {
    pending.set(key(name, args), client.rpc(name, args).catch(() => null));
  }
  start(cached ? "get_catalog_version" : "get_catalog_bootstrap", {});
  const slug = /^\/product\/([a-z0-9-]+)\/?$/.exec(path)?.[1];
  if (slug) start("get_catalog_product_by_slug", { product_slug: slug });
  return {
    async rpc(name, args = {}, options = {}) {
      const id = key(name, args);
      const early = pending.get(id);
      pending.delete(id);
      if (early && !options.signal) {
        const result = await early;
        if (result) return result;
      }
      return client.rpc(name, args, options);
    }
  };
}

if (typeof window !== "undefined") {
  const config = window.SOFIEVKA_CATALOG_CONFIG;
  if (config?.source === "supabase" && window.sofievkaCatalogRemoteRequested === undefined
      && !window.SOFIEVKA_DEV_CATALOG_SOURCE && config.supabase?.url && config.supabase?.publishableKey) {
    let cached = false;
    try { cached = !!sessionStorage.getItem("sofievka-catalog-bootstrap-v2"); } catch {}
    window.sofievkaEarlyCatalog = { config, client: warmClient(config.supabase, cached, location.pathname) };
  }
}
