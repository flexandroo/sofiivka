-- The layout enum is shared by carousel and promo tiles. Both valid layouts
-- already have image, mobile image and focus fields. Existing covers stay intact.
alter table public.homepage_banners drop constraint if exists homepage_banners_hero_cover_check;

create or replace function public.get_homepage_banners()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'hero', coalesce((
      select jsonb_agg(public._banner_public_json(picked.banner) order by picked.position)
      from (
        select candidate as banner, row_number() over (order by candidate.sort_order, candidate.created_at) as position
        from public.homepage_banners candidate
        where candidate.placement = 'hero' and public._banner_live(candidate)
        order by candidate.sort_order, candidate.created_at limit 12
      ) picked
    ), '[]'::jsonb),
    'promo', coalesce((
      select jsonb_agg(public._banner_public_json(picked.banner) order by picked.position)
      from (
        select candidate as banner, row_number() over (order by candidate.sort_order, candidate.created_at) as position
        from public.homepage_banners candidate
        where candidate.placement = 'promo' and public._banner_live(candidate)
        order by candidate.sort_order, candidate.created_at limit 2
      ) picked
    ), '[]'::jsonb)
  )
$$;

create or replace function public.admin_list_banners()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_active_admin() then
    raise exception using errcode = '42501', message = 'Not authorized';
  end if;
  return jsonb_build_object(
    'canEdit', public.can_manage_content(),
    'limits', jsonb_build_object('hero', 12, 'promo', 2),
    'banners', coalesce((
      select jsonb_agg(public._banner_admin_json(banner) order by banner.placement, banner.sort_order, banner.created_at)
      from public.homepage_banners banner
    ), '[]'::jsonb),
    'history', coalesce((
      select jsonb_agg(jsonb_build_object(
        'createdAt', entry.created_at,
        'actor', coalesce(profile.name, 'Невідомий працівник'),
        'action', entry.action,
        'placement', entry.placement,
        'title', coalesce(entry.changes #>> '{title,to}', entry.changes #>> '{title,from}', entry.changes ->> 'label'),
        'fields', (select coalesce(jsonb_agg(key order by key), '[]'::jsonb) from jsonb_object_keys(entry.changes) key where key <> 'label')
      ) order by entry.created_at desc)
      from (select * from public.homepage_banners_audit audit order by audit.created_at desc limit 20) entry
      left join public.admin_profiles profile on profile.user_id = entry.actor_id
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.admin_save_banner(banner_id uuid, payload jsonb, expected_updated_at timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  target public.homepage_banners%rowtype;
  cleaned public.homepage_banners%rowtype;
  before_row jsonb;
  after_row jsonb;
  changes jsonb;
  focus_raw jsonb;
begin
  perform public._banners_require_editor();
  if payload is null or jsonb_typeof(payload) <> 'object' then
    raise exception using errcode = '22023', message = 'Некоректні дані банера.';
  end if;

  if banner_id is not null then
    select * into target from public.homepage_banners banner where banner.internal_id = banner_id for update;
    if not found then raise exception using errcode = 'P0002', message = 'Банер не знайдено. Оновіть сторінку.'; end if;
    if expected_updated_at is null or target.updated_at <> expected_updated_at then
      raise exception using errcode = '40001', message = 'Банер уже змінив інший працівник. Оновіть сторінку.';
    end if;
  end if;

  cleaned.placement := coalesce(nullif(payload ->> 'placement', ''), target.placement);
  if cleaned.placement is null or cleaned.placement not in ('hero', 'promo') then
    raise exception using errcode = '22023', message = 'Оберіть місце показу: слайдер або плитка.';
  end if;
  cleaned.layout := coalesce(nullif(payload ->> 'layout', ''), 'cover');
  if cleaned.layout not in ('cover', 'product') then
    raise exception using errcode = '22023', message = 'Невідомий вигляд банера.';
  end if;

  cleaned.image_url := public._banner_url(payload -> 'imageUrl', 'Зображення', true);
  cleaned.mobile_image_url := public._banner_url(payload -> 'mobileImageUrl', 'Зображення для телефона');
  cleaned.image_alt := public._banner_text(payload -> 'imageAlt', 'Опис зображення', 200);
  focus_raw := payload -> 'imageFocus';
  if focus_raw is null or jsonb_typeof(focus_raw) = 'null' or btrim(focus_raw #>> '{}') = '' then
    cleaned.image_focus := 50;
  elsif (focus_raw #>> '{}') ~ '^\d{1,3}$' and (focus_raw #>> '{}')::integer between 0 and 100 then
    cleaned.image_focus := (focus_raw #>> '{}')::smallint;
  else
    raise exception using errcode = '22023', message = 'Фокус зображення: ціле число від 0 до 100.';
  end if;
  cleaned.logo_url := public._banner_url(payload -> 'logoUrl', 'Логотип');
  cleaned.logo_alt := public._banner_text(payload -> 'logoAlt', 'Назва бренду на логотипі', 80);
  if cleaned.placement = 'promo' then
    cleaned.logo_url := '';
    cleaned.logo_alt := '';
  end if;
  cleaned.kicker := public._banner_text(payload -> 'kicker', 'Надзаголовок', 120, false, cleaned.placement = 'hero');
  cleaned.title := public._banner_text(payload -> 'title', 'Заголовок', 160, true);
  cleaned.body := public._banner_text(payload -> 'text', 'Текст', 300);
  cleaned.button_label := public._banner_text(payload -> 'buttonLabel', 'Текст кнопки', 40);
  cleaned.link_url := public._banner_url(payload -> 'linkUrl', 'Посилання', true);

  if payload ? 'active' and jsonb_typeof(payload -> 'active') not in ('boolean', 'null') then
    raise exception using errcode = '22023', message = 'Некоректне значення «Показувати на сайті».';
  end if;
  cleaned.active := coalesce((payload ->> 'active')::boolean, true);
  cleaned.date_from := public._banner_time(payload -> 'dateFrom', 'Показувати з');
  cleaned.date_to := public._banner_time(payload -> 'dateTo', 'Показувати до');
  if cleaned.date_from is not null and cleaned.date_to is not null and cleaned.date_to < cleaned.date_from then
    raise exception using errcode = '22023', message = 'Дата завершення показу раніша за дату початку.';
  end if;

  if banner_id is null or cleaned.placement <> target.placement then
    if (select count(*) from public.homepage_banners banner where banner.placement = cleaned.placement) >= (case when cleaned.placement = 'hero' then 24 else 12 end) then
      raise exception using errcode = '22023', message = 'Досягнуто ліміту збережених банерів (24 слайди або 12 плиток).';
    end if;
    cleaned.sort_order := (select coalesce(max(banner.sort_order), 0) + 10 from public.homepage_banners banner where banner.placement = cleaned.placement);
  else
    cleaned.sort_order := target.sort_order;
  end if;

  if banner_id is null then
    insert into public.homepage_banners (placement, layout, image_url, mobile_image_url, image_alt, image_focus, logo_url, logo_alt,
      kicker, title, body, button_label, link_url, sort_order, active, date_from, date_to, created_by, updated_by)
    values (cleaned.placement, cleaned.layout, cleaned.image_url, cleaned.mobile_image_url, cleaned.image_alt, cleaned.image_focus,
      cleaned.logo_url, cleaned.logo_alt, cleaned.kicker, cleaned.title, cleaned.body, cleaned.button_label, cleaned.link_url,
      cleaned.sort_order, cleaned.active, cleaned.date_from, cleaned.date_to, auth.uid(), auth.uid())
    returning * into target;
    insert into public.homepage_banners_audit (banner_id, placement, action, actor_id, changes)
    values (target.internal_id, target.placement, 'create', auth.uid(),
      jsonb_build_object('title', jsonb_build_object('from', null, 'to', target.title)));
    return jsonb_build_object('banner', public._banner_admin_json(target));
  end if;

  before_row := to_jsonb(target);
  update public.homepage_banners set
    placement = cleaned.placement, layout = cleaned.layout, image_url = cleaned.image_url,
    mobile_image_url = cleaned.mobile_image_url, image_alt = cleaned.image_alt, image_focus = cleaned.image_focus,
    logo_url = cleaned.logo_url, logo_alt = cleaned.logo_alt, kicker = cleaned.kicker, title = cleaned.title,
    body = cleaned.body, button_label = cleaned.button_label, link_url = cleaned.link_url, sort_order = cleaned.sort_order,
    active = cleaned.active, date_from = cleaned.date_from, date_to = cleaned.date_to
  where internal_id = target.internal_id
  returning * into target;
  after_row := to_jsonb(target);

  select coalesce(jsonb_object_agg(field, jsonb_build_object('from', before_row -> field, 'to', after_row -> field)), '{}'::jsonb)
  into changes
  from unnest(array['placement', 'layout', 'image_url', 'mobile_image_url', 'image_alt', 'image_focus', 'logo_url', 'logo_alt',
    'kicker', 'title', 'body', 'button_label', 'link_url', 'active', 'date_from', 'date_to']) field
  where before_row -> field is distinct from after_row -> field;

  if changes <> '{}'::jsonb then
    update public.homepage_banners set updated_at = clock_timestamp(), updated_by = auth.uid()
    where internal_id = target.internal_id
    returning * into target;
    insert into public.homepage_banners_audit (banner_id, placement, action, actor_id, changes)
    values (target.internal_id, target.placement, 'update', auth.uid(),
      changes || case when changes ? 'title' then '{}'::jsonb else jsonb_build_object('label', target.title) end);
  end if;
  return jsonb_build_object('banner', public._banner_admin_json(target));
end;
$$;
