-- =====================================================================
-- Taxi : péages et suppléments (aéroport, nuit) ; arrondi selon la devise
-- (FCFA à l'unité, dollar au cent) ; courses aéroport avec numéro de vol,
-- suivi d'atterrissage et heure de départ conseillée au chauffeur.
-- =====================================================================

-- Péages : un point (gare de péage, pont) et un rayon ; la course paie le péage si son trajet
-- passe à moins de radius_km du point, ou si le péage est sur le chemin (détour < 12 %).
create table if not exists toll_points (
  id          uuid primary key default gen_random_uuid(),
  city_id     uuid not null references cities(id) on delete cascade,
  name        text not null,
  lat         double precision not null,
  lng         double precision not null,
  radius_km   numeric(6,2) not null default 0.6,
  amount      numeric(12,2) not null check (amount >= 0),
  modes       transport_mode[] not null default '{taxi}',
  status      record_status not null default 'active',
  note        text,
  unique (city_id, name)
);
alter table toll_points enable row level security;
drop policy if exists toll_read on toll_points;
create policy toll_read on toll_points for select using (true);
drop policy if exists toll_admin on toll_points;
create policy toll_admin on toll_points for all using (is_super_admin()) with check (is_super_admin());
grant select on toll_points to anon, authenticated;
grant insert, update, delete on toll_points to authenticated;

-- Suppléments (par ville et par mode, sur la grille tarifaire)
alter table fare_policies add column if not exists airport_fee numeric(12,2) not null default 0;
alter table fare_policies add column if not exists night_pct numeric(5,2) not null default 0;
alter table fare_policies add column if not exists night_start time not null default '22:00';
alter table fare_policies add column if not exists night_end time not null default '06:00';

-- Course : détail du prix, réservation à l'avance, vol
alter table ride_requests add column if not exists fare_breakdown jsonb;
alter table ride_requests add column if not exists scheduled_at timestamptz;
alter table ride_requests add column if not exists flight_number text;
alter table ride_requests add column if not exists flight_status text
  check (flight_status in ('scheduled', 'en_route', 'landed', 'delayed', 'cancelled', 'unknown'));
alter table ride_requests add column if not exists flight_eta timestamptz;
alter table ride_requests add column if not exists flight_updated_at timestamptz;
alter table ride_requests add column if not exists driver_notice text;

create or replace function city_currency(p_city uuid) returns text
language sql stable security definer set search_path = public as $$
  select co.currency_code from cities c join countries co on co.id = c.country_id where c.id = p_city
$$;
grant execute on function city_currency(uuid) to anon, authenticated;

-- Arrondi : sans centimes pour le franc CFA (XAF, XOF), au cent pour les autres devises
create or replace function money_round(p_amount numeric, p_cur text) returns numeric
language sql immutable as $$
  select case when p_cur in ('XAF', 'XOF') then round(p_amount) else round(p_amount, 2) end
$$;

create or replace function quote_fare(p_city uuid, p_company uuid, p_mode transport_mode,
                                      p_km numeric default 0, p_minutes numeric default 0)
returns numeric
language plpgsql stable security definer set search_path = public as $$
declare f fare_policies;
begin
  f := fare_policy_for(p_city, p_company, p_mode);
  if f.id is null then
    raise exception 'Aucun tarif actif pour le mode % dans cette ville', p_mode;
  end if;
  if f.fare_type = 'flat' then
    return f.base_amount;
  end if;
  return greatest(f.min_amount,
                  money_round(f.base_amount + f.per_km * coalesce(p_km, 0) + f.per_minute * coalesce(p_minutes, 0), city_currency(p_city)));
end $$;

-- Distance (km) d'un point au segment A→B, en projection plane locale
create or replace function km_point_segment(plat double precision, plng double precision,
  alat double precision, alng double precision, blat double precision, blng double precision) returns double precision
language plpgsql immutable as $$
declare kx double precision := 111.32 * cos(radians((alat + blat) / 2)); ky double precision := 110.57;
  x1 double precision := alng * kx; y1 double precision := alat * ky; x2 double precision := blng * kx; y2 double precision := blat * ky;
  px double precision := plng * kx; py double precision := plat * ky; dx double precision := x2 - x1; dy double precision := y2 - y1;
  t double precision;
begin
  if dx = 0 and dy = 0 then return sqrt((px - x1) ^ 2 + (py - y1) ^ 2); end if;
  t := greatest(0, least(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)));
  return sqrt((px - (x1 + t * dx)) ^ 2 + (py - (y1 + t * dy)) ^ 2);
end $$;

-- Devis taxi détaillé : base + péages + supplément aéroport + majoration de nuit
create or replace function taxi_quote(p_city uuid, p_mode transport_mode,
  p_plat double precision, p_plng double precision, p_dlat double precision, p_dlng double precision,
  p_km numeric default null, p_min numeric default null, p_at timestamptz default null) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare f fare_policies; v_km numeric; v_min numeric; v_base numeric; v_cur text; v_tolls jsonb; v_toll numeric;
  v_air numeric := 0; v_night numeric := 0; v_local time; v_tz text; v_total numeric;
begin
  v_km := route_km(p_plat, p_plng, p_dlat, p_dlng, p_km);
  -- durée : ~24 km/h en ville sur les 8 premiers km, ~55 km/h au-delà (voies rapides)
  v_min := case when p_min is null then least(v_km, 8) * 2.5 + greatest(v_km - 8, 0) * 1.1 else least(p_min, v_km * 6) end;
  v_cur := city_currency(p_city);
  v_base := quote_fare(p_city, null, p_mode, v_km, v_min);
  f := fare_policy_for(p_city, null, p_mode);
  select coalesce(jsonb_agg(jsonb_build_object('name', t.name, 'amount', t.amount) order by t.name), '[]'::jsonb), coalesce(sum(t.amount), 0)
    into v_tolls, v_toll
  from toll_points t
  where t.city_id = p_city and t.status = 'active' and p_mode = any (t.modes)
    and (km_point_segment(t.lat, t.lng, p_plat, p_plng, p_dlat, p_dlng) <= t.radius_km
         -- ou le péage est sur le chemin : passer par lui allonge le trajet de moins de 12 %
         or (km_between(p_plat, p_plng, p_dlat, p_dlng) > 2
             and km_between(t.lat, t.lng, p_dlat, p_dlng) > t.radius_km and km_between(t.lat, t.lng, p_plat, p_plng) > t.radius_km
             and km_between(p_plat, p_plng, t.lat, t.lng) + km_between(t.lat, t.lng, p_dlat, p_dlng) <= 1.12 * km_between(p_plat, p_plng, p_dlat, p_dlng)));
  if coalesce(f.airport_fee, 0) > 0 and exists (
      select 1 from stops s where s.city_id = p_city and s.kind = 'airport'
        and (km_between(s.lat, s.lng, p_plat, p_plng) < 2 or km_between(s.lat, s.lng, p_dlat, p_dlng) < 2)) then
    v_air := f.airport_fee;
  end if;
  select co.timezone into v_tz from cities c join countries co on co.id = c.country_id where c.id = p_city;
  v_local := (coalesce(p_at, now()) at time zone coalesce(v_tz, 'UTC'))::time;
  if coalesce(f.night_pct, 0) > 0 and (
      (f.night_start > f.night_end and (v_local >= f.night_start or v_local < f.night_end))
      or (f.night_start <= f.night_end and v_local >= f.night_start and v_local < f.night_end)) then
    v_night := money_round(v_base * f.night_pct / 100, v_cur);
  end if;
  v_total := v_base + v_toll + v_air + v_night;
  return jsonb_build_object('currency', v_cur, 'km', round(v_km, 2), 'minutes', round(v_min), 'base', v_base,
    'tolls', v_tolls, 'toll_total', v_toll, 'airport_fee', v_air, 'night', v_night, 'night_pct', f.night_pct, 'total', v_total);
end $$;
grant execute on function taxi_quote(uuid, transport_mode, double precision, double precision, double precision, double precision, numeric, numeric, timestamptz) to anon, authenticated;

-- Commande : prix détaillé, réservation à l'avance et numéro de vol
drop function if exists request_ride(uuid, transport_mode, text, double precision, double precision, text, double precision, double precision, numeric, numeric);
create or replace function request_ride(p_city uuid, p_mode transport_mode,
    p_pickup_label text, p_pickup_lat double precision, p_pickup_lng double precision,
    p_dropoff_label text, p_dropoff_lat double precision, p_dropoff_lng double precision,
    p_route_km numeric default null, p_route_min numeric default null,
    p_scheduled_at timestamptz default null, p_flight text default null)
returns ride_requests
language plpgsql security definer set search_path = public, extensions as $$
declare r ride_requests; q jsonb; v_flight text;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  if p_mode not in ('taxi', 'scooter') then raise exception 'Mode non disponible à la demande'; end if;
  if p_scheduled_at is not null and p_scheduled_at < now() - interval '5 minutes' then
    raise exception 'L’heure de prise en charge est déjà passée';
  end if;
  v_flight := nullif(upper(regexp_replace(coalesce(p_flight, ''), '\s', '', 'g')), '');
  if v_flight is not null and v_flight !~ '^[A-Z0-9]{2,3}[0-9]{1,4}[A-Z]?$' then
    raise exception 'Numéro de vol invalide (exemple : AF886, ET935, UA924)';
  end if;
  q := taxi_quote(p_city, p_mode, p_pickup_lat, p_pickup_lng, p_dropoff_lat, p_dropoff_lng, p_route_km, p_route_min, p_scheduled_at);
  insert into ride_requests (city_id, passenger_id, mode, pickup_label, pickup_lat, pickup_lng,
                             dropoff_label, dropoff_lat, dropoff_lng, distance_km, route_minutes, quoted_amount,
                             fare_breakdown, scheduled_at, flight_number, flight_status)
  values (p_city, auth.uid(), p_mode, p_pickup_label, p_pickup_lat, p_pickup_lng,
          p_dropoff_label, p_dropoff_lat, p_dropoff_lng, (q->>'km')::numeric, (q->>'minutes')::numeric, (q->>'total')::numeric,
          q, p_scheduled_at, v_flight, case when v_flight is not null then 'scheduled' end)
  returning * into r;
  return r;
end $$;
grant execute on function request_ride(uuid, transport_mode, text, double precision, double precision, text, double precision, double precision, numeric, numeric, timestamptz, text) to authenticated;

-- Statut du vol : mis à jour par le service de suivi (Edge Function flight-tracker),
-- par la régulation, ou par le chauffeur de la course (démo). À l'atterrissage, le
-- chauffeur reçoit l'avis et l'heure de départ conseillée.
create or replace function set_flight_status(p_ride uuid, p_status text, p_eta timestamptz default null) returns ride_requests
language plpgsql security definer set search_path = public as $$
declare r ride_requests; v_notice text;
begin
  select * into r from ride_requests where id = p_ride;
  if r.id is null or r.flight_number is null then raise exception 'Course sans numéro de vol'; end if;
  if auth.uid() is not null and not (is_super_admin() or r.driver_id = auth.uid()
      or (r.company_id is not null and is_admin_of(r.company_id))) then
    raise exception 'Accès refusé';
  end if;
  v_notice := case p_status
    when 'landed' then 'Vol ' || r.flight_number || ' atterri' || coalesce(' à ' || to_char(coalesce(p_eta, now()), 'HH24:MI'), '') || ' : le client sort d’ici 15 à 25 min, rendez-vous au point de prise en charge.'
    when 'delayed' then 'Vol ' || r.flight_number || ' retardé' || coalesce(', arrivée prévue ' || to_char(p_eta, 'HH24:MI'), '') || ' : départ décalé.'
    when 'cancelled' then 'Vol ' || r.flight_number || ' annulé : contactez le client avant de partir.'
    when 'en_route' then 'Vol ' || r.flight_number || ' en vol' || coalesce(', arrivée prévue ' || to_char(p_eta, 'HH24:MI'), '') || '.'
    else null end;
  update ride_requests set flight_status = p_status, flight_eta = coalesce(p_eta, flight_eta, case when p_status = 'landed' then now() end),
         flight_updated_at = now(), driver_notice = coalesce(v_notice, driver_notice)
  where id = p_ride returning * into r;
  return r;
end $$;
grant execute on function set_flight_status(uuid, text, timestamptz) to authenticated;

-- Vue courses : devise de la ville et heure de départ conseillée au chauffeur
drop view if exists v_rides;
create view v_rides with (security_invoker = true) as
select r.*, coalesce(p.full_name, r.guest_name) as passenger_name, coalesce(p.phone, r.guest_phone) as passenger_phone,
       v.fleet_number, v.plate, d.call_sign, cl.name as client_name, city_currency(r.city_id) as currency_code,
       case when r.flight_number is not null then coalesce(r.flight_eta, r.scheduled_at) + interval '20 minutes' else r.scheduled_at end as pickup_at
from ride_requests r left join profiles p on p.id = r.passenger_id
left join vehicles v on v.id = r.vehicle_id left join drivers d on d.id = r.driver_id
left join clients cl on cl.id = r.client_id;
grant select on v_rides to authenticated;

-- Plafond de tarif (ex. métro de Washington : prix selon la distance, plafonné)
alter table fare_policies add column if not exists max_amount numeric(12,2);

-- La vue des tarifs expose les nouveaux champs (suppléments, plafond)
drop view if exists v_fare_policies;
create view v_fare_policies with (security_invoker = true) as
select f.*, ci.name as city_name, co.name as company_name, ct.currency_code
from fare_policies f join cities ci on ci.id = f.city_id join countries ct on ct.id = ci.country_id
left join companies co on co.id = f.company_id;
grant select on v_fare_policies to anon, authenticated;

-- Péages avec le nom de la ville et la devise (super console)
create or replace view v_toll_points with (security_invoker = true) as
select t.*, ci.name as city_name, ct.currency_code
from toll_points t join cities ci on ci.id = t.city_id join countries ct on ct.id = ci.country_id;
grant select on v_toll_points to anon, authenticated;
grant execute on function set_flight_status(uuid, text, timestamptz) to service_role;
