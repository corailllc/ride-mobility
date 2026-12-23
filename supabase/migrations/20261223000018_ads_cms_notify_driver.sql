-- =====================================================================
-- 1. Régie publicitaire et CMS des annonces : tablettes (taxis, bus), bornes, écrans AVI des stations
-- 2. Notifications SMS / WhatsApp (Twilio) et e-mails (Mailchimp Transactional) : file d'envoi
-- 3. App chauffeur façon Lyft : notes, refus et taux d'acceptation, mode destination, alerte
--    sécurité, zones de forte demande
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Régie publicitaire
-- ---------------------------------------------------------------------
alter table ad_campaigns alter column media_url drop not null;
alter table ad_campaigns drop constraint if exists ad_campaigns_media_type_check;
alter table ad_campaigns add constraint ad_campaigns_media_type_check check (media_type in ('image', 'video', 'text'));
alter table ad_campaigns add column if not exists target_screens text[] not null default '{tablet,kiosk,avi_screen}';
alter table ad_campaigns add column if not exists target_cities uuid[] not null default '{}';
alter table ad_campaigns add column if not exists target_stops uuid[] not null default '{}';
alter table ad_campaigns add column if not exists days int[] not null default '{1,2,3,4,5,6,7}';   -- 1 = lundi
alter table ad_campaigns add column if not exists time_from time;
alter table ad_campaigns add column if not exists time_to time;
alter table ad_campaigns add column if not exists headline text;
alter table ad_campaigns add column if not exists body text;
alter table ad_campaigns add column if not exists cta_label text;
alter table ad_campaigns add column if not exists cta_url text;          -- affiché en QR code à l'écran
alter table ad_campaigns add column if not exists bg_color text;
alter table ad_campaigns add column if not exists weight int not null default 1 check (weight between 1 and 10);
alter table ad_campaigns add column if not exists max_impressions int;
alter table ad_campaigns add column if not exists approval text not null default 'approved'
  check (approval in ('draft', 'pending', 'approved', 'rejected'));
alter table ad_campaigns add column if not exists rejection_reason text;
alter table ad_impressions add column if not exists screen text;
create index if not exists ad_impressions_screen on ad_impressions (campaign_id, screen);

-- Ville et station d'un équipement (véhicule, station ou borne du partenaire)
create or replace function device_city(d devices) returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce((select city_id from vehicles where id = d.vehicle_id),
                  (select city_id from stops where id = d.stop_id),
                  (select city_id from clients where id = d.client_id))
$$;

-- Programme d'annonces de n'importe quel écran (tablette, borne, AVI) : campagnes validées,
-- en cours, ciblant ce type d'écran, sa ville, sa station, le jour et l'heure locaux, sa position,
-- et dans la limite de diffusions achetées. Le poids sert à répartir le temps d'antenne.
create or replace function device_playlist(p_token text, p_lat double precision default null, p_lng double precision default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare d devices; v vehicles; a assignments; v_city uuid; v_tz text; v_now timestamp; v_dow int; v_t time;
begin
  d := device_auth(p_token);
  if d.type not in ('tablet', 'kiosk', 'avi_screen') then raise exception 'Cet appareil n’affiche pas d’annonces'; end if;
  select * into v from vehicles where id = d.vehicle_id;
  select * into a from assignments where vehicle_id = v.id and status = 'in_progress' order by started_at desc limit 1;
  v_city := device_city(d);
  select co.timezone into v_tz from cities c join countries co on co.id = c.country_id where c.id = v_city;
  v_now := now() at time zone coalesce(v_tz, 'Africa/Brazzaville');
  v_dow := extract(isodow from v_now); v_t := v_now::time;
  return jsonb_build_object(
    'screen', d.type, 'label', d.label,
    'vehicle', case when v.id is null then null else jsonb_build_object('fleet_number', v.fleet_number, 'mode', v.mode) end,
    'line', (select jsonb_build_object('code', code, 'name', name, 'color', color) from lines where id = a.line_id),
    'ads', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'media_url', c.media_url, 'media_type', c.media_type,
                     'duration_s', c.duration_s, 'headline', c.headline, 'body', c.body, 'cta_label', c.cta_label, 'cta_url', c.cta_url,
                     'bg_color', c.bg_color, 'weight', c.weight, 'advertiser', cl.name) order by c.priority desc, c.created_at)
              from ad_campaigns c left join clients cl on cl.id = c.advertiser_id
              where c.company_id = d.company_id and c.status = 'active' and c.approval = 'approved'
                and d.type::text = any (c.target_screens)
                and c.starts_at <= v_now::date and (c.ends_at is null or c.ends_at >= v_now::date)
                and v_dow = any (c.days)
                and (c.time_from is null or c.time_to is null
                     or (c.time_from <= c.time_to and v_t between c.time_from and c.time_to)
                     or (c.time_from > c.time_to and (v_t >= c.time_from or v_t <= c.time_to)))
                and (cardinality(c.target_cities) = 0 or v_city = any (c.target_cities))
                and (cardinality(c.target_stops) = 0 or d.stop_id = any (c.target_stops))
                and (v.id is null or v.mode = any (c.target_modes))
                and (cardinality(c.target_lines) = 0 or a.line_id = any (c.target_lines))
                and (c.zone_lat is null or p_lat is null or km_between(c.zone_lat, c.zone_lng, p_lat, p_lng) / 1.3 <= c.zone_radius_km)
                and (c.max_impressions is null or (select count(*) from ad_impressions i where i.campaign_id = c.id) < c.max_impressions)),
              '[]'::jsonb));
end $$;
grant execute on function device_playlist(text, double precision, double precision) to anon, authenticated;

-- Comptage des diffusions par écran
create or replace function device_ad_log(p_token text, p_campaigns uuid[], p_lat double precision default null, p_lng double precision default null)
returns int language plpgsql security definer set search_path = public, extensions as $$
declare d devices; n int;
begin
  d := device_auth(p_token);
  if cardinality(p_campaigns) > 50 then raise exception 'Trop de diffusions en une fois'; end if;
  insert into ad_impressions (campaign_id, device_id, vehicle_id, lat, lng, screen)
  select c, d.id, d.vehicle_id, p_lat, p_lng, d.type::text from unnest(p_campaigns) c
  where exists (select 1 from ad_campaigns x where x.id = c and x.company_id = d.company_id);
  get diagnostics n = row_count;
  return n;
end $$;
grant execute on function device_ad_log(text, uuid[], double precision, double precision) to anon, authenticated;

-- Validation des annonces par l'administrateur de la compagnie (une annonce créée par la
-- régulation ou un commercial reste « à valider » ; refus motivé)
create or replace function review_ad(p_campaign uuid, p_ok boolean, p_reason text default null) returns ad_campaigns
language plpgsql security definer set search_path = public as $$
declare c ad_campaigns;
begin
  select * into c from ad_campaigns where id = p_campaign;
  if c.id is null then raise exception 'Campagne introuvable'; end if;
  if not is_admin_of(c.company_id) then raise exception 'Seul un administrateur valide les annonces'; end if;
  update ad_campaigns set approval = case when p_ok then 'approved' else 'rejected' end,
         rejection_reason = case when p_ok then null else coalesce(p_reason, 'Refusée') end
  where id = p_campaign returning * into c;
  return c;
end $$;
revoke execute on function review_ad(uuid, boolean, text) from public, anon;
grant execute on function review_ad(uuid, boolean, text) to authenticated;

-- Une annonce créée ou modifiée par un non-administrateur repasse « à valider »
create or replace function ad_needs_review() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not is_admin_of(new.company_id) then
    new.approval := 'pending'; new.rejection_reason := null;
  end if;
  return new;
end $$;
drop trigger if exists ad_review on ad_campaigns;
create trigger ad_review before insert or update of media_url, headline, body, cta_url, target_screens on ad_campaigns
  for each row execute function ad_needs_review();

drop view if exists v_ad_stats;
create view v_ad_stats with (security_invoker = true) as
select c.*, cl.name as advertiser_name,
       (select count(*) from ad_impressions i where i.campaign_id = c.id) as impressions,
       (select count(*) from ad_impressions i where i.campaign_id = c.id and i.at > now() - interval '1 day') as impressions_24h,
       (select count(*) from ad_impressions i where i.campaign_id = c.id and i.screen = 'tablet') as imp_tablet,
       (select count(*) from ad_impressions i where i.campaign_id = c.id and i.screen = 'kiosk') as imp_kiosk,
       (select count(*) from ad_impressions i where i.campaign_id = c.id and i.screen = 'avi_screen') as imp_avi,
       round((select count(*) from ad_impressions i where i.campaign_id = c.id) * c.cpm / 1000, 2) as revenue,
       company_currency(c.company_id) as currency
from ad_campaigns c left join clients cl on cl.id = c.advertiser_id;
grant select on v_ad_stats to authenticated;

-- ---------------------------------------------------------------------
-- 2. Notifications : file d'envoi (SMS et WhatsApp par Twilio, e-mails par Mailchimp Transactional)
--    La fonction serveur notify-dispatch envoie les messages en attente.
-- ---------------------------------------------------------------------
alter table profiles add column if not exists notify_sms boolean not null default true;
alter table profiles add column if not exists notify_email boolean not null default true;

create table if not exists notifications_outbox (
  id           bigint generated always as identity primary key,
  channel      text not null check (channel in ('sms', 'whatsapp', 'email')),
  to_address   text not null,
  template     text not null,
  subject      text,
  body         text not null,
  user_id      uuid references profiles(id) on delete set null,
  ride_id      uuid references ride_requests(id) on delete set null,
  status       text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'skipped')),
  attempts     int not null default 0,
  error        text,
  provider_ref text,
  created_at   timestamptz not null default now(),
  sent_at      timestamptz
);
create index if not exists outbox_pending on notifications_outbox (created_at) where status = 'pending';
alter table notifications_outbox enable row level security;
create policy outbox_super on notifications_outbox for select using (is_super_admin() or user_id = auth.uid());
grant select on notifications_outbox to authenticated;

-- Numéro au format international (+242…, +225…, +1…) à partir du numéro saisi et du pays
create or replace function e164(p_phone text, p_country_prefix text) returns text
language sql immutable set search_path = public as $$
  select case
    when p_phone is null or regexp_replace(p_phone, '[^0-9+]', '', 'g') = '' then null
    when regexp_replace(p_phone, '[^0-9+]', '', 'g') like '+%' then regexp_replace(p_phone, '[^0-9+]', '', 'g')
    when regexp_replace(p_phone, '[^0-9]', '', 'g') like '00%' then '+' || substr(regexp_replace(p_phone, '[^0-9]', '', 'g'), 3)
    else coalesce(p_country_prefix, '') || ltrim(regexp_replace(p_phone, '[^0-9]', '', 'g'), '0') end
$$;

create or replace function notify_user(p_user uuid, p_template text, p_body text, p_ride uuid default null, p_city uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare p profiles; v_prefix text; v_to text;
begin
  select * into p from profiles where id = p_user;
  if p.id is null or not p.notify_sms or p.phone is null then return; end if;
  select co.phone_prefix into v_prefix from cities c join countries co on co.id = c.country_id where c.id = coalesce(p_city, p.city_id);
  v_to := e164(p.phone, coalesce(v_prefix, '+242'));
  if v_to is null or length(v_to) < 8 then return; end if;
  insert into notifications_outbox (channel, to_address, template, body, user_id, ride_id) values ('sms', v_to, p_template, left(p_body, 320), p_user, p_ride);
end $$;

-- Messages automatiques : course acceptée, chauffeur arrivé, course terminée (voyageur) ;
-- vol atterri (chauffeur) ; virement envoyé (chauffeur)
create or replace function notify_on_ride() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_name text; v_plate text; v_cur text;
begin
  if new.passenger_id is null then return new; end if;
  select coalesce(pr.full_name, 'votre chauffeur') into v_name from profiles pr where pr.id = new.driver_id;
  select plate into v_plate from vehicles where id = new.vehicle_id;
  v_cur := city_currency(new.city_id);
  if new.status is distinct from old.status then
    if new.status = 'accepted' then
      perform notify_user(new.passenger_id, 'ride_accepted', 'RIDE : ' || v_name || coalesce(' (' || v_plate || ')', '') || ' a accepté votre course et arrive à ' || coalesce(new.pickup_label, 'votre position') || '.', new.id, new.city_id);
    elsif new.status = 'arrived' then
      perform notify_user(new.passenger_id, 'ride_arrived', 'RIDE : votre chauffeur est arrivé' || coalesce(' (' || v_plate || ')', '') || '. Il vous attend au point de prise en charge.', new.id, new.city_id);
    elsif new.status = 'completed' then
      perform notify_user(new.passenger_id, 'ride_completed', 'RIDE : course terminée, ' || new.quoted_amount || ' ' || case when v_cur in ('XAF', 'XOF') then 'FCFA' else v_cur end || '. Merci et à bientôt !', new.id, new.city_id);
    end if;
  end if;
  if new.flight_status = 'landed' and old.flight_status is distinct from 'landed' and new.driver_id is not null then
    perform notify_user(new.driver_id, 'flight_landed', 'RIDE : ' || coalesce(new.driver_notice, 'le vol ' || new.flight_number || ' a atterri.'), new.id, new.city_id);
  end if;
  return new;
end $$;
drop trigger if exists ride_notify on ride_requests;
create trigger ride_notify after update on ride_requests for each row execute function notify_on_ride();

create or replace function notify_on_payout() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'sent' and old.status is distinct from 'sent' then
    perform notify_user(new.driver_id, 'payout_sent', 'RIDE : ' || new.amount || ' ' || case when new.currency in ('XAF', 'XOF') then 'FCFA' else new.currency end
      || ' virés sur votre compte Corail Pay ' || coalesce(new.account, '') || '.');
  end if;
  return new;
end $$;
drop trigger if exists payout_notify on driver_payouts;
create trigger payout_notify after update on driver_payouts for each row execute function notify_on_payout();

-- Résultat d'envoi (fonction serveur)
create or replace function mark_notification(p_id bigint, p_status text, p_ref text default null, p_error text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') <> 'service_role' then raise exception 'Accès refusé'; end if;
  update notifications_outbox set status = p_status, provider_ref = coalesce(p_ref, provider_ref), error = p_error,
         attempts = attempts + 1, sent_at = case when p_status = 'sent' then now() else sent_at end where id = p_id;
end $$;
revoke execute on function mark_notification(bigint, text, text, text), notify_user(uuid, text, text, uuid, uuid) from public, anon, authenticated;
grant execute on function mark_notification(bigint, text, text, text) to service_role;

-- ---------------------------------------------------------------------
-- 3. App chauffeur façon Lyft
-- ---------------------------------------------------------------------
alter table ride_requests add column if not exists passenger_rating smallint check (passenger_rating between 1 and 5);  -- note du voyageur par le chauffeur
alter table ride_requests add column if not exists driver_rating smallint check (driver_rating between 1 and 5);        -- note du chauffeur par le voyageur
alter table ride_requests add column if not exists tip numeric(12,2) not null default 0;
alter table drivers add column if not exists dest_label text;
alter table drivers add column if not exists dest_lat double precision;
alter table drivers add column if not exists dest_lng double precision;

create table if not exists ride_declines (
  ride_id   uuid not null references ride_requests(id) on delete cascade,
  driver_id uuid not null references drivers(id) on delete cascade,
  at        timestamptz not null default now(),
  primary key (ride_id, driver_id)
);
alter table ride_declines enable row level security;
create policy declines_own on ride_declines for select using (driver_id = auth.uid() or is_staff_of((select company_id from drivers where id = driver_id)));
grant select on ride_declines to authenticated;

create or replace function decline_ride(p_ride uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from drivers where id = auth.uid()) then raise exception 'Réservé aux chauffeurs'; end if;
  insert into ride_declines (ride_id, driver_id) values (p_ride, auth.uid()) on conflict do nothing;
end $$;

-- Le chauffeur note le voyageur ; le voyageur note le chauffeur (et peut laisser un pourboire,
-- reversé à 100 % au chauffeur)
create or replace function rate_passenger(p_ride uuid, p_stars int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_stars not between 1 and 5 then raise exception 'Note de 1 à 5'; end if;
  update ride_requests set passenger_rating = p_stars where id = p_ride and driver_id = auth.uid() and status = 'completed';
  if not found then raise exception 'Course introuvable'; end if;
end $$;

create or replace function rate_driver(p_ride uuid, p_stars int, p_tip numeric default 0) returns void
language plpgsql security definer set search_path = public as $$
declare r ride_requests; v_cur text;
begin
  if p_stars not between 1 and 5 then raise exception 'Note de 1 à 5'; end if;
  if coalesce(p_tip, 0) < 0 then raise exception 'Pourboire invalide'; end if;
  update ride_requests set driver_rating = p_stars, tip = coalesce(p_tip, 0)
   where id = p_ride and passenger_id = auth.uid() and status = 'completed' and driver_rating is null returning * into r;
  if r.id is null then raise exception 'Course introuvable ou déjà notée'; end if;
  update drivers set rating = (select round(avg(driver_rating)::numeric, 2) from ride_requests where driver_id = r.driver_id and driver_rating is not null)
   where id = r.driver_id;
  if coalesce(p_tip, 0) > 0 then
    v_cur := city_currency(r.city_id);
    insert into driver_earnings (driver_id, company_id, kind, label, gross, platform_fee, net, currency)
    select r.driver_id, d.company_id, 'bonus', 'Pourboire · ' || coalesce(r.pickup_label, '') || ' → ' || coalesce(r.dropoff_label, ''), p_tip, 0, p_tip, v_cur
    from drivers d where d.id = r.driver_id;
  end if;
end $$;

-- Mode destination : le chauffeur ne reçoit que les courses qui le rapprochent de sa destination
create or replace function set_my_destination(p_label text, p_lat double precision, p_lng double precision) returns drivers
language plpgsql security definer set search_path = public as $$
declare d drivers;
begin
  update drivers set dest_label = p_label, dest_lat = p_lat, dest_lng = p_lng where id = auth.uid() returning * into d;
  if d.id is null then raise exception 'Réservé aux chauffeurs'; end if;
  return d;
end $$;

-- Alerte sécurité (bouton SOS) : position envoyée à la salle de contrôle de la compagnie
create table if not exists safety_alerts (
  id         uuid primary key default gen_random_uuid(),
  company_id uuid references companies(id) on delete cascade,
  user_id    uuid not null references profiles(id) on delete cascade,
  ride_id    uuid references ride_requests(id) on delete set null,
  kind       text not null default 'sos' check (kind in ('sos', 'incident', 'accident')),
  lat        double precision,
  lng        double precision,
  note       text,
  status     text not null default 'open' check (status in ('open', 'handled')),
  created_at timestamptz not null default now(),
  handled_at timestamptz
);
alter table safety_alerts enable row level security;
create policy safety_read on safety_alerts for select using (user_id = auth.uid() or is_staff_of(company_id));
create policy safety_update on safety_alerts for update using (is_staff_of(company_id)) with check (is_staff_of(company_id));
grant select, update on safety_alerts to authenticated;

create or replace function raise_safety_alert(p_kind text, p_lat double precision, p_lng double precision, p_note text default null, p_ride uuid default null)
returns safety_alerts language plpgsql security definer set search_path = public as $$
declare s safety_alerts; v_comp uuid;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  select company_id into v_comp from drivers where id = auth.uid();
  if v_comp is null and p_ride is not null then select coalesce(company_id, (select company_id from drivers where id = r.driver_id)) into v_comp from ride_requests r where id = p_ride; end if;
  insert into safety_alerts (company_id, user_id, ride_id, kind, lat, lng, note) values (v_comp, auth.uid(), p_ride, coalesce(p_kind, 'sos'), p_lat, p_lng, p_note)
  returning * into s;
  return s;
end $$;

-- Zones de forte demande (2 dernières heures), comme la carte de chaleur des apps de VTC
create or replace function demand_zones(p_city uuid) returns table (lat double precision, lng double precision, requests int)
language sql stable security definer set search_path = public as $$
  select round(pickup_lat::numeric, 2)::double precision, round(pickup_lng::numeric, 2)::double precision, count(*)::int
  from ride_requests where city_id = p_city and requested_at > now() - interval '2 hours' and pickup_lat is not null
  group by 1, 2 having count(*) >= 1 order by 3 desc limit 30
$$;

-- Tableau de bord du chauffeur : note, taux d'acceptation, courses, heures en ligne
create or replace view v_driver_stats with (security_invoker = true) as
select d.id as driver_id, d.rating,
  (select count(*) from ride_requests r where r.driver_id = d.id and r.status = 'completed') as rides_done,
  (select count(*) from ride_requests r where r.driver_id = d.id and r.status = 'completed' and r.completed_at > now() - interval '7 days') as rides_week,
  (select count(*) from ride_requests r where r.driver_id = d.id and r.requested_at > now() - interval '30 days') as accepted_30d,
  (select count(*) from ride_declines x where x.driver_id = d.id and x.at > now() - interval '30 days') as declined_30d,
  round(100.0 * (select count(*) from ride_requests r where r.driver_id = d.id and r.requested_at > now() - interval '30 days')
    / nullif((select count(*) from ride_requests r where r.driver_id = d.id and r.requested_at > now() - interval '30 days')
      + (select count(*) from ride_declines x where x.driver_id = d.id and x.at > now() - interval '30 days'), 0)) as acceptance_pct,
  round(coalesce((select sum(extract(epoch from (coalesce(a.ended_at, now()) - a.started_at))) / 3600 from assignments a
    where a.driver_id = d.id and a.started_at >= date_trunc('day', now())), 0)::numeric, 1) as online_hours_today,
  (select round(avg(passenger_rating)::numeric, 1) from ride_requests r where r.driver_id = d.id and r.passenger_rating is not null) as given_avg
from drivers d;
grant select on v_driver_stats to authenticated;

revoke execute on function decline_ride(uuid), rate_passenger(uuid, int), rate_driver(uuid, int, numeric), set_my_destination(text, double precision, double precision),
  raise_safety_alert(text, double precision, double precision, text, uuid), demand_zones(uuid) from public, anon;
grant execute on function decline_ride(uuid), rate_passenger(uuid, int), rate_driver(uuid, int, numeric), set_my_destination(text, double precision, double precision),
  raise_safety_alert(text, double precision, double precision, text, uuid), demand_zones(uuid) to authenticated;

-- La vue des courses reprend les nouvelles colonnes (notes, pourboire)
drop view if exists v_rides;
create view v_rides with (security_invoker = true) as
select r.*, coalesce(p.full_name, r.guest_name) as passenger_name, coalesce(p.phone, r.guest_phone) as passenger_phone,
       v.fleet_number, v.plate, d.call_sign, cl.name as client_name, city_currency(r.city_id) as currency_code,
       case when r.flight_number is not null then coalesce(r.flight_eta, r.scheduled_at) + interval '20 minutes' else r.scheduled_at end as pickup_at,
       (select round(avg(x.passenger_rating)::numeric, 1) from ride_requests x where x.passenger_id = r.passenger_id and x.passenger_rating is not null) as passenger_score,
       dp.full_name as driver_name, dr.rating as driver_score
from ride_requests r left join profiles p on p.id = r.passenger_id
left join vehicles v on v.id = r.vehicle_id left join drivers d on d.id = r.driver_id
left join clients cl on cl.id = r.client_id left join profiles dp on dp.id = r.driver_id left join drivers dr on dr.id = r.driver_id;
grant select on v_rides to authenticated;

-- Écran AVI ouvert sans code d'équipement (affichage public d'une station) : annonces ciblant
-- les écrans de station de la ville (ou cette station). Les diffusions ne sont comptées que
-- pour les écrans enregistrés (code d'équipement), afin de ne facturer que des vues réelles.
create or replace function stop_playlist(p_stop uuid) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare s stops; v_tz text; v_now timestamp; v_dow int; v_t time;
begin
  select * into s from stops where id = p_stop;
  if s.id is null then return '{"ads": []}'::jsonb; end if;
  select co.timezone into v_tz from cities c join countries co on co.id = c.country_id where c.id = s.city_id;
  v_now := now() at time zone coalesce(v_tz, 'Africa/Brazzaville'); v_dow := extract(isodow from v_now); v_t := v_now::time;
  return jsonb_build_object('ads', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'media_url', c.media_url, 'media_type', c.media_type,
      'duration_s', c.duration_s, 'headline', c.headline, 'body', c.body, 'cta_label', c.cta_label, 'cta_url', c.cta_url,
      'bg_color', c.bg_color, 'weight', c.weight, 'advertiser', cl.name) order by c.priority desc)
    from ad_campaigns c left join clients cl on cl.id = c.advertiser_id
    where c.status = 'active' and c.approval = 'approved' and 'avi_screen' = any (c.target_screens)
      and c.starts_at <= v_now::date and (c.ends_at is null or c.ends_at >= v_now::date) and v_dow = any (c.days)
      and (c.time_from is null or c.time_to is null or (c.time_from <= c.time_to and v_t between c.time_from and c.time_to)
           or (c.time_from > c.time_to and (v_t >= c.time_from or v_t <= c.time_to)))
      and (cardinality(c.target_stops) = 0 or s.id = any (c.target_stops))
      and (cardinality(c.target_cities) = 0 or s.city_id = any (c.target_cities))
      and exists (select 1 from company_cities cc where cc.company_id = c.company_id and cc.city_id = s.city_id)
      and (c.max_impressions is null or (select count(*) from ad_impressions i where i.campaign_id = c.id) < c.max_impressions)), '[]'::jsonb));
end $$;
grant execute on function stop_playlist(uuid) to anon, authenticated;
