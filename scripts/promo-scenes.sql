-- Run after both WebPs and cover styles reach the live storefront.
-- Both original slots keep their destinations, placement and analytics IDs.
do $promos$
declare changed integer;
begin
  with covers(original, photo, focus, alt, headline, description) as (
    values
      ('assets/products/ecosoft/mo650mecostd/01.webp', 'assets/images/home-promo-ecosoft-v2.webp',
        71, 'Вода з крана фільтра наповнює склянку',
        'Чиста вода для дому', 'Зворотний осмос із мінералізацією'),
      ('assets/images/hero-climate.webp', 'assets/images/home-promo-climate-v2.webp',
        70, 'Настінний кондиціонер у вітальні',
        'Комфорт цілий рік', 'Підбір за площею та режимом роботи')
  )
  update public.homepage_banners b
  set layout = 'cover', image_url = c.photo, image_focus = c.focus,
      title = c.headline, body = c.description, image_alt = c.alt, updated_at = now()
  from covers c
  where b.placement = 'promo' and b.active and b.image_url = c.original
    and b.updated_by is null and b.date_from is null and b.date_to is null
    and coalesce(b.mobile_image_url, '') = '';
  get diagnostics changed = row_count;
  if changed not in (0, 2) then
    raise exception 'Promo pair changed since review, skipping both photos';
  end if;
end;
$promos$;
