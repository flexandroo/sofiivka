-- Publish after deploying the WebP assets. A fresh database runs
-- brand-banners.sql first. Keep the original IDs, links, copy and ordering.
do $scenes$
declare
  changed integer;
begin
  lock table public.homepage_banners in share row exclusive mode;
  with photos(brand, original, photo, focus, alt) as (
    values
      ('Grundfos', 'assets/products/grundfos/98374697-main.webp',
        'assets/images/home-hero-grundfos-v2.webp', 66, 'Насосна станція Grundfos CMBE'),
      ('REHAU', 'assets/products/rehau/images/hh0ob7f2tl36plnjoi7o0fs28g.webp',
        'assets/images/home-hero-rehau-v2.webp', 48, 'Універсальна труба REHAU RAUTITAN stabil'),
      ('Altep', 'assets/products/altep/6nzipytqrnaj4pcrfguqwphylfghtaq47b5te05m-54cb01cfb4.webp',
        'assets/images/home-hero-altep-v2.webp', 60, 'Твердопаливний котел Altep MAX'),
      ('TECH', 'assets/products/tech/b-121100-15032024-st-294-plus-bialy-prosto-nozka-zestaw-7fe9c1e75f.webp',
        'assets/images/home-hero-tech-v2.webp', 72, 'Кімнатний термостат TECH'),
      ('Wilo', 'assets/products/wilo/series/wilo246408-48a33ea585.webp',
        'assets/images/home-hero-wilo-v2.webp', 73, 'Циркуляційний насос Wilo Atmos PICO'),
      ('BAXI', 'assets/products/baxi/duo-teccompactefront-2019-46a862fe1c.webp',
        'assets/images/home-hero-baxi-v2.webp', 61, 'Газовий котел BAXI DUO-TEC Compact E'),
      ('General Fittings', 'assets/products/general-fittings/2100.01-12cffe6d11.webp',
        'assets/images/home-hero-general-fittings-v2.webp', 69, 'Латунний фітинг General Fittings'),
      ('FENIKS', 'assets/products/feniks/kotel-tverdopalivniy-feniks-ser-ya-b-pellet-10-kvt-6-d3203772d1.webp',
        'assets/images/home-hero-feniks-v2.webp', 70, 'Пелетний котел FENIKS із бункером'),
      ('Tervix', 'assets/products/tervix/4922613-1-1.webp',
        'assets/images/home-hero-tervix-v2.webp', 57, 'Датчик протікання Tervix на підлозі біля води')
  )
  update public.homepage_banners b
  set layout = 'cover', image_url = p.photo, image_focus = p.focus,
      image_alt = p.alt, updated_at = now()
  from photos p
  where b.placement = 'hero' and b.active and b.layout = 'product'
    and b.logo_alt = p.brand and b.image_url = p.original
    and b.updated_by is null and b.date_from is null and b.date_to is null
    and b.image_focus = 50 and coalesce(b.mobile_image_url, '') = '';

  get diagnostics changed = row_count;
  if changed not in (0, 9) then
    raise exception 'Banner set changed since review, skipping photo rollout';
  end if;
end;
$scenes$;
