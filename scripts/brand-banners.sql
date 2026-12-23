-- One-time release content, after the storefront understands product slides.
-- Keep the original three slides switched off so they can be restored. Do
-- nothing on a later re-run. Never replace an edited or scheduled campaign.
do $release$
begin
  lock table public.homepage_banners in share row exclusive mode;
  if (select count(*) from public.homepage_banners where placement='hero') = 15
      and (select count(*) from public.homepage_banners where placement='hero' and active) = 12 then return; end if;
  if (select count(*) from public.homepage_banners where placement='hero') <> 3 or
      (select count(*) from public.homepage_banners where placement='hero'
        and active and updated_by is null and date_from is null and date_to is null
        and image_url in ('assets/images/home-hero-termojet-pumps-v1.jpg',
          'assets/images/home-hero-ecosoft-water-v1.jpg','assets/images/home-hero-termojet-automation-v1.jpg')) <> 3 then
    raise exception 'Homepage banners changed since review';
  end if;
  update public.homepage_banners set active=false, sort_order=sort_order+200, updated_at=now() where placement='hero';
  insert into public.homepage_banners (placement, layout, logo_alt, logo_url, title, body, button_label, image_alt, image_url, image_focus, link_url, sort_order)
  values
    ('hero', 'cover', 'Termojet', 'assets/brands/termojet.png', 'Циркуляційні насоси', 'Підберіть насос за напором, витратою та монтажною довжиною.', 'Обрати насос', 'Насоси Termojet для опалення', 'assets/images/home-hero-termojet-pumps-v1.webp', 57, '/catalog/heating/system-circulation?brand=termojet', 10),
    ('hero', 'cover', 'Ecosoft', 'assets/brands/ecosoft.png', 'Питна вода для дому', 'Порівняйте ціни й комплектацію систем зворотного осмосу.', 'Обрати фільтр', 'Системи зворотного осмосу Ecosoft', 'assets/images/home-hero-ecosoft-water-v1.webp', 18, '/catalog/water-treatment/drinking-water/reverse-osmosis', 20),
    ('hero', 'product', 'Grundfos', 'assets/brands/grundfos.svg', 'Стабільний тиск води', 'Насосні станції для будинків із кількома точками водорозбору.', 'До станцій', 'Насосна станція Grundfos CMBE', 'assets/products/grundfos/98374697-main.webp', 50, '/catalog/water-supply/pressure-boosting?brand=grundfos', 30),
    ('hero', 'product', 'REHAU', 'assets/brands/rehau.svg', 'Труби для води й тепла', 'Знайдіть потрібний діаметр труби для водопроводу або опалення.', 'До труб', 'Універсальна труба REHAU RAUTITAN stabil', 'assets/products/rehau/images/hh0ob7f2tl36plnjoi7o0fs28g.webp', 50, '/catalog/water-supply/water-heating-pipes?brand=rehau', 40),
    ('hero', 'cover', 'Hunter', '', 'Полив газону', 'Оберіть роторні дощувачі за радіусом дії та сектором поливу.', 'До дощувачів', 'Роторний дощувач Hunter у саду', 'assets/products/hunter/001-pgp-ultra.webp', 29, '/catalog/irrigation/sprinklers/rotors', 50),
    ('hero', 'product', 'Altep', 'assets/brands/altep.webp', 'Твердопаливні котли', 'Порівняйте моделі за потужністю та розміром камери згоряння.', 'До котлів', 'Твердопаливний котел Altep MAX', 'assets/products/altep/6nzipytqrnaj4pcrfguqwphylfghtaq47b5te05m-54cb01cfb4.webp', 50, '/catalog/heating/heat-generation/solid-fuel-boilers?brand=altep', 60),
    ('hero', 'product', 'TECH', 'assets/brands/tech.webp', 'Кімнатні термостати', 'Дротові й бездротові моделі для керування температурою в кімнаті.', 'До термостатів', 'Кімнатний термостат TECH', 'assets/products/tech/b-121100-15032024-st-294-plus-bialy-prosto-nozka-zestaw-7fe9c1e75f.webp', 50, '/catalog/heating/automation/room-thermostats?brand=tech', 70),
    ('hero', 'product', 'Wilo', 'assets/brands/wilo.svg', 'Циркуляція в системі опалення', 'Перевірте монтажну довжину насоса та діаметр підключення.', 'Обрати насос', 'Циркуляційний насос Wilo Atmos PICO', 'assets/products/wilo/series/wilo246408-48a33ea585.webp', 50, '/catalog/heating/system-circulation?brand=wilo', 80),
    ('hero', 'product', 'BAXI', 'assets/brands/baxi.svg', 'Газові котли', 'Підберіть котел для опалення або для опалення й гарячої води.', 'До котлів', 'Газовий котел BAXI DUO-TEC Compact E', 'assets/products/baxi/duo-teccompactefront-2019-46a862fe1c.webp', 50, '/catalog/heating/heat-generation/gas-boilers?brand=baxi', 90),
    ('hero', 'product', 'General Fittings', 'assets/brands/general-fittings.svg', 'Фітинги для труб', 'Знайдіть з’єднання за діаметром, типом різьби та матеріалом.', 'До фітингів', 'Латунний фітинг General Fittings', 'assets/products/general-fittings/2100.01-12cffe6d11.webp', 50, '/catalog/water-supply/pipe-fittings?brand=general-fittings', 100),
    ('hero', 'product', 'FENIKS', 'assets/brands/feniks.png', 'Пелетні котли', 'Порівняйте потужність котлів і варіанти комплектації пальником.', 'До котлів', 'Пелетний котел FENIKS із бункером', 'assets/products/feniks/kotel-tverdopalivniy-feniks-ser-ya-b-pellet-10-kvt-6-d3203772d1.webp', 50, '/catalog/heating/heat-generation/pellet-boilers?brand=feniks', 110),
    ('hero', 'product', 'Tervix', 'assets/brands/tervix.png', 'Захист від протікань', 'Підберіть комплект датчиків і кранів за кількістю вводів води.', 'До комплектів', 'Комплект захисту від затоплення Tervix', 'assets/products/tervix/4922613-1-1.webp', 50, '/catalog/water-supply/leak-protection?brand=tervix', 120);
  if jsonb_array_length(public.get_homepage_banners()->'hero') <> 12 then raise exception 'Carousel is incomplete'; end if;
end;
$release$;
