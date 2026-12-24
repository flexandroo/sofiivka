-- The server and the browser resolve the active snapshot plus the exact
-- path segment before loading a product. Keep visibility checks in the view.
set local lock_timeout = '2s';
create index catalog_cards_slug_lookup_idx
  on public.catalog_product_cards ((card ->> 'slug'), snapshot_version);
reset lock_timeout;
