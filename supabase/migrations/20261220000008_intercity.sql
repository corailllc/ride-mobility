-- =====================================================================
-- Voyages interurbains (train, autocar) et itinéraires multimodaux
-- RIDE agit comme intégrateur et comparateur (logique de type GDS) :
--  · les opérateurs publient liaisons, départs, classes, places et bagages ;
--  · le voyageur compare, réserve un trajet complet (ex. taxi → train → taxi) ;
--  · une réservation (PNR) contient une étape par mode, chacune avec son billet,
--    validé à chaque étape ; le prix est la somme des étapes.
-- =====================================================================

alter type transport_mode add value if not exists 'autocar';
alter type payment_purpose add value if not exists 'booking';
-- Routeur 5G embarqué : connectivité des équipements ; le portail captif voyageurs
-- est fourni par Corail Telecom (adresse du portail dans devices.settings.portal_url)
alter type device_type add value if not exists 'router';

alter table stops add column if not exists kind text not null default 'stop'
  check (kind in ('stop', 'station', 'bus_station', 'airport', 'port', 'poi'));

create table intercity_routes (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references companies(id) on delete cascade,   -- l'opérateur
  mode          transport_mode not null,
  name          text not null,
  origin_stop   uuid not null references stops(id),
  dest_stop     uuid not null references stops(id),
  distance_km   numeric(8,1) not null,
  duration_min  int not null,
  checkin_min   int not null default 30,          -- présence en gare avant le départ
  seat_layout   text not null default '2+2',
  status        record_status not null default 'active',
  check (origin_stop <> dest_stop)
);

create table trip_classes (
  id                  uuid primary key default gen_random_uuid(),
  route_id            uuid not null references intercity_routes(id) on delete cascade,
  code                text not null,
  name                text not null,
  price               numeric(12,2) not null check (price >= 0),
  seats               int not null check (seats > 0),
  baggage_included_kg int not null default 20,
  sort                int not null default 1,
  unique (route_id, code)
);

create table trips (
  id          uuid primary key default gen_random_uuid(),
  route_id    uuid not null references intercity_routes(id) on delete cascade,
  departs_at  timestamptz not null,
  arrives_at  timestamptz not null,
  vehicle_id  uuid references vehicles(id),
  status      text not null default 'scheduled' check (status in ('scheduled', 'boarding', 'departed', 'arrived', 'cancelled')),
  unique (route_id, departs_at),
  check (arrives_at > departs_at)
);
create index on trips (departs_at);

create table baggage_options (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references companies(id) on delete cascade,
  name        text not null,
  extra_kg    int not null,
  price       numeric(12,2) not null,
  status      record_status not null default 'active'
);

create table bookings (
  id             uuid primary key default gen_random_uuid(),
  pnr            text not null unique default upper(substr(encode(gen_random_bytes(4), 'hex'), 1, 6)),
  passenger_id   uuid not null references profiles(id),
  status         text not null default 'held' check (status in ('held', 'confirmed', 'cancelled', 'expired')),
  total_amount   numeric(12,2) not null default 0,
  currency       char(3) not null default 'XAF',
  payment_id     uuid references payments(id),
  traveller_name text,
  from_label     text,
  to_label       text,
  departs_at     timestamptz,
  arrives_at     timestamptz,
  expires_at     timestamptz not null default now() + interval '20 minutes',
  created_at     timestamptz not null default now()
);

create table booking_segments (
  id            uuid primary key default gen_random_uuid(),
  booking_id    uuid not null references bookings(id) on delete cascade,
  seq           int not null,
  mode          transport_mode not null,
  company_id    uuid references companies(id),
  from_label    text not null,
  from_lat      double precision, from_lng double precision,
  to_label      text not null,
  to_lat        double precision, to_lng double precision,
  departs_at    timestamptz not null,
  arrives_at    timestamptz not null,
  trip_id       uuid references trips(id),
  class_id      uuid references trip_classes(id),
  seat_no       text,
  baggage_option_id uuid references baggage_options(id),
  baggage_kg    int,
  line_code     text,
  distance_km   numeric(8,2),
  price         numeric(12,2) not null default 0,
  ticket_code   text unique,
  ride_id       uuid references ride_requests(id),
  status        text not null default 'pending' check (status in ('pending', 'issued', 'used', 'cancelled')),
  validated_at  timestamptz,
  unique (booking_id, seq)
);
create unique index booking_seat_unique on booking_segments (trip_id, seat_no)
  where seat_no is not null and status <> 'cancelled';

alter table ride_requests add column if not exists segment_id uuid references booking_segments(id);

-- ---------------------------------------------------------------------
-- Places
-- ---------------------------------------------------------------------
create or replace function seats_left(p_trip uuid, p_class uuid) returns int
language sql stable security definer set search_path = public, extensions as $$
  select c.seats - (select count(*) from booking_segments s join bookings b on b.id = s.booking_id
                     where s.trip_id = p_trip and s.class_id = p_class and s.status <> 'cancelled'
                       and (b.status = 'confirmed' or (b.status = 'held' and b.expires_at > now())))::int
  from trip_classes c where c.id = p_class
$$;

create or replace function trip_seats(p_trip uuid) returns jsonb
language sql stable security definer set search_path = public, extensions as $$
  select coalesce(jsonb_agg(s.seat_no), '[]'::jsonb) from booking_segments s join bookings b on b.id = s.booking_id
  where s.trip_id = p_trip and s.seat_no is not null and s.status <> 'cancelled'
    and (b.status = 'confirmed' or (b.status = 'held' and b.expires_at > now()))
$$;

-- Comparateur : tous les départs entre deux villes un jour donné, toutes compagnies
create or replace function search_trips(p_from_city uuid, p_to_city uuid, p_date date)
returns table (trip_id uuid, route_id uuid, operator text, company_id uuid, mode transport_mode,
               origin text, destination text, departs_at timestamptz, arrives_at timestamptz, duration_min int,
               class_id uuid, class_code text, class_name text, price numeric, seats_left int, baggage_included_kg int,
               checkin_min int)
language sql stable security definer set search_path = public, extensions as $$
  select t.id, r.id, co.name, co.id, r.mode, so.name, sd.name, t.departs_at, t.arrives_at,
         (extract(epoch from t.arrives_at - t.departs_at) / 60)::int,
         c.id, c.code, c.name, c.price, seats_left(t.id, c.id), c.baggage_included_kg, r.checkin_min
  from trips t join intercity_routes r on r.id = t.route_id join companies co on co.id = r.company_id
  join stops so on so.id = r.origin_stop join stops sd on sd.id = r.dest_stop
  join trip_classes c on c.route_id = r.id
  where so.city_id = p_from_city and sd.city_id = p_to_city and r.status = 'active' and co.status = 'active'
    and t.status in ('scheduled', 'boarding') and (t.departs_at at time zone 'Africa/Brazzaville')::date = p_date
    and t.departs_at > now()
  order by c.price, t.departs_at
$$;

-- ---------------------------------------------------------------------
-- Planificateur multimodal : premier kilomètre, voyage principal, dernier kilomètre
-- ---------------------------------------------------------------------
create or replace function nearest_city(p_lat double precision, p_lng double precision) returns uuid
language sql stable security definer set search_path = public, extensions as $$
  select id from cities where status = 'active' order by (lat - p_lat)^2 + (lng - p_lng)^2 limit 1
$$;

-- Étape urbaine : bus si une ligne relie les deux arrêts les plus proches, sinon taxi
create or replace function urban_leg(p_city uuid, p_mode transport_mode, p_from_label text, p_from_lat double precision, p_from_lng double precision,
    p_to_label text, p_to_lat double precision, p_to_lng double precision, p_start timestamptz)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare km numeric := km_between(p_from_lat, p_from_lng, p_to_lat, p_to_lng); mins int; price numeric;
  s1 stops; s2 stops; ln record;
begin
  if p_mode = 'bus' then
    select * into s1 from stops where city_id = p_city order by (lat - p_from_lat)^2 + (lng - p_from_lng)^2 limit 1;
    select * into s2 from stops where city_id = p_city order by (lat - p_to_lat)^2 + (lng - p_to_lng)^2 limit 1;
    select * into ln from find_routes(s1.id, s2.id) limit 1;
    if ln.line_id is null or s1.id = s2.id then return null; end if;
    price := quote_fare(p_city, null, 'bus');
    mins := ln.minutes + 12;   -- attente moyenne + marche
    return jsonb_build_object('mode', 'bus', 'line_code', ln.code, 'from_label', s1.name, 'from_lat', s1.lat, 'from_lng', s1.lng,
      'to_label', s2.name, 'to_lat', s2.lat, 'to_lng', s2.lng, 'distance_km', ln.km, 'departs_at', p_start,
      'arrives_at', p_start + make_interval(mins => mins), 'price', price);
  end if;
  mins := ceil(km * 2.5)::int + 10;   -- approche du taxi comprise
  begin price := quote_fare(p_city, null, 'taxi', km, km * 2.5); exception when others then return null; end;
  return jsonb_build_object('mode', 'taxi', 'from_label', p_from_label, 'from_lat', p_from_lat, 'from_lng', p_from_lng,
    'to_label', p_to_label, 'to_lat', p_to_lat, 'to_lng', p_to_lng, 'distance_km', km,
    'departs_at', p_start, 'arrives_at', p_start + make_interval(mins => mins), 'price', price);
end $$;

create or replace function plan_journey(p_from_label text, p_from_lat double precision, p_from_lng double precision,
    p_to_label text, p_to_lat double precision, p_to_lng double precision, p_date date,
    p_first_mode transport_mode default 'taxi', p_last_mode transport_mode default 'taxi')
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare c1 uuid := nearest_city(p_from_lat, p_from_lng); c2 uuid := nearest_city(p_to_lat, p_to_lng);
  v_out jsonb := '[]'::jsonb; t record; os stops; ds stops; v_first jsonb; v_last jsonb; legs jsonb; dep timestamptz;
begin
  if c1 = c2 then
    v_first := urban_leg(c1, 'taxi', p_from_label, p_from_lat, p_from_lng, p_to_label, p_to_lat, p_to_lng, now());
    return jsonb_build_array(jsonb_build_object('legs', jsonb_build_array(v_first), 'total', v_first->'price'));
  end if;
  for t in select * from search_trips(c1, c2, p_date) loop
    select s.* into os from stops s join intercity_routes r on r.origin_stop = s.id where r.id = t.route_id;
    select s.* into ds from stops s join intercity_routes r on r.dest_stop = s.id where r.id = t.route_id;
    -- départ de chez soi calculé à rebours : arrivée en gare avant l'heure de présentation
    v_first := urban_leg(c1, p_first_mode, p_from_label, p_from_lat, p_from_lng, os.name, os.lat, os.lng, now());
    if v_first is null then v_first := urban_leg(c1, 'taxi', p_from_label, p_from_lat, p_from_lng, os.name, os.lat, os.lng, now()); end if;
    dep := t.departs_at - make_interval(mins => t.checkin_min)
           - ((v_first->>'arrives_at')::timestamptz - (v_first->>'departs_at')::timestamptz);
    if dep < now() then continue; end if;
    v_first := jsonb_set(jsonb_set(v_first, '{departs_at}', to_jsonb(dep)),
             '{arrives_at}', to_jsonb(t.departs_at - make_interval(mins => t.checkin_min)));
    v_last := urban_leg(c2, p_last_mode, ds.name, ds.lat, ds.lng, p_to_label, p_to_lat, p_to_lng, t.arrives_at + interval '10 minutes');
    if v_last is null then v_last := urban_leg(c2, 'taxi', ds.name, ds.lat, ds.lng, p_to_label, p_to_lat, p_to_lng, t.arrives_at + interval '10 minutes'); end if;
    legs := jsonb_build_array(v_first,
      jsonb_build_object('mode', t.mode, 'operator', t.operator, 'company_id', t.company_id, 'trip_id', t.trip_id,
        'class_id', t.class_id, 'class_name', t.class_name, 'from_label', t.origin, 'from_lat', os.lat, 'from_lng', os.lng,
        'to_label', t.destination, 'to_lat', ds.lat, 'to_lng', ds.lng, 'departs_at', t.departs_at, 'arrives_at', t.arrives_at,
        'price', t.price, 'seats_left', t.seats_left, 'baggage_included_kg', t.baggage_included_kg, 'checkin_min', t.checkin_min),
      v_last);
    v_out := v_out || jsonb_build_object('legs', legs,
      'total', (v_first->>'price')::numeric + t.price + (v_last->>'price')::numeric,
      'departs_at', dep, 'arrives_at', v_last->>'arrives_at', 'seats_left', t.seats_left,
      'main_mode', t.mode, 'operator', t.operator);
  end loop;
  return v_out;
end $$;

-- Réservation : le serveur recalcule l'itinéraire choisi (prix non modifiables par le client)
create or replace function book_journey(p_from_label text, p_from_lat double precision, p_from_lng double precision,
    p_to_label text, p_to_lat double precision, p_to_lng double precision,
    p_trip uuid, p_class uuid, p_first_mode transport_mode default 'taxi', p_last_mode transport_mode default 'taxi',
    p_baggage uuid default null, p_seat text default null, p_traveller text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare it jsonb; leg jsonb; b bookings; i int := 0; bag baggage_options; total numeric := 0; seat text;
  cls trip_classes; pay payments; dt date;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  select (departs_at at time zone 'Africa/Brazzaville')::date into dt from trips where id = p_trip;
  select x into it from jsonb_array_elements(plan_journey(p_from_label, p_from_lat, p_from_lng, p_to_label, p_to_lat, p_to_lng,
                                                            dt, p_first_mode, p_last_mode)) x
  where (x->'legs'->1->>'trip_id')::uuid = p_trip and (x->'legs'->1->>'class_id')::uuid = p_class limit 1;
  if it is null then raise exception 'Ce départ n’est plus disponible'; end if;
  if (it->'legs'->1->>'seats_left')::int <= 0 then raise exception 'Plus de place dans cette classe'; end if;
  select * into cls from trip_classes where id = p_class;
  select * into bag from baggage_options where id = p_baggage and status = 'active';
  -- place : celle choisie si libre, sinon la première libre de la classe
  seat := p_seat;
  if seat is null or trip_seats(p_trip) ? seat then
    select cls.code || '-' || n into seat from generate_series(1, cls.seats) n
    where not (trip_seats(p_trip) ? (cls.code || '-' || n)) order by n limit 1;
  end if;
  insert into bookings (passenger_id, traveller_name, from_label, to_label, departs_at, arrives_at)
  values (auth.uid(), coalesce(p_traveller, (select full_name from profiles where id = auth.uid())), p_from_label, p_to_label,
          (it->>'departs_at')::timestamptz, (it->>'arrives_at')::timestamptz)
  returning * into b;
  for leg in select * from jsonb_array_elements(it->'legs') loop
    i := i + 1;
    insert into booking_segments (booking_id, seq, mode, company_id, from_label, from_lat, from_lng, to_label, to_lat, to_lng,
        departs_at, arrives_at, trip_id, class_id, seat_no, baggage_option_id, baggage_kg, line_code, distance_km, price)
    values (b.id, i, (leg->>'mode')::transport_mode, (leg->>'company_id')::uuid, leg->>'from_label',
        (leg->>'from_lat')::float8, (leg->>'from_lng')::float8, leg->>'to_label', (leg->>'to_lat')::float8, (leg->>'to_lng')::float8,
        (leg->>'departs_at')::timestamptz, (leg->>'arrives_at')::timestamptz, (leg->>'trip_id')::uuid, (leg->>'class_id')::uuid,
        case when leg ? 'trip_id' then seat end, case when leg ? 'trip_id' then bag.id end,
        case when leg ? 'trip_id' then cls.baggage_included_kg + coalesce(bag.extra_kg, 0) end,
        leg->>'line_code', (leg->>'distance_km')::numeric,
        (leg->>'price')::numeric + case when leg ? 'trip_id' then coalesce(bag.price, 0) else 0 end);
  end loop;
  select sum(price) into total from booking_segments where booking_id = b.id;
  update bookings set total_amount = total where id = b.id returning * into b;
  insert into payments (passenger_id, amount, currency, purpose, reference_id, metadata)
  values (auth.uid(), total, b.currency, 'booking', b.id, jsonb_build_object('booking_id', b.id, 'pnr', b.pnr))
  returning * into pay;
  update bookings set payment_id = pay.id where id = b.id;
  return jsonb_build_object('booking_id', b.id, 'pnr', b.pnr, 'total', total, 'payment', to_jsonb(pay), 'seat', seat);
end $$;

-- Émission des billets d'une réservation payée (appelée par confirm_payment)
create or replace function issue_booking(p_booking uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  update bookings set status = 'confirmed' where id = p_booking and status = 'held';
  update booking_segments set status = 'issued',
         ticket_code = 'R' || upper(substr(encode(gen_random_bytes(5), 'hex'), 1, 9))
  where booking_id = p_booking and status = 'pending';
  insert into audit_log (action, entity, entity_id) values ('booking_issued', 'bookings', p_booking);
end $$;
revoke execute on function issue_booking(uuid) from public, anon, authenticated;

-- Le voyageur commande le taxi prépayé d'une étape au moment voulu
create or replace function request_segment_ride(p_segment uuid) returns ride_requests
language plpgsql security definer set search_path = public, extensions as $$
declare s booking_segments; b bookings; r ride_requests;
begin
  select * into s from booking_segments where id = p_segment;
  select * into b from bookings where id = s.booking_id;
  if b.passenger_id <> auth.uid() or b.status <> 'confirmed' or s.mode <> 'taxi' or s.status <> 'issued' then
    raise exception 'Étape non disponible';
  end if;
  if s.ride_id is not null then select * into r from ride_requests where id = s.ride_id; return r; end if;
  insert into ride_requests (city_id, passenger_id, mode, source, pickup_label, pickup_lat, pickup_lng,
      dropoff_label, dropoff_lat, dropoff_lng, distance_km, quoted_amount, segment_id, payment_id)
  values (nearest_city(s.from_lat, s.from_lng), auth.uid(), 'taxi', 'app', s.from_label, s.from_lat, s.from_lng,
      s.to_label, s.to_lat, s.to_lng, coalesce(s.distance_km, 0), s.price, s.id, b.payment_id)
  returning * into r;
  update booking_segments set ride_id = r.id, status = 'used', validated_at = now() where id = s.id;
  return r;
end $$;

-- Contrôle à bord (train, autocar, bus) : billet d'étape
create or replace function validate_segment(p_code text, p_assignment uuid) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare s booking_segments; a assignments; v vehicles; t trips;
begin
  select * into a from assignments where id = p_assignment and driver_id = auth.uid() and status = 'in_progress';
  if a.id is null then return jsonb_build_object('ok', false, 'message', 'Service non démarré'); end if;
  select * into v from vehicles where id = a.vehicle_id;
  select * into s from booking_segments where ticket_code = upper(p_code) for update;
  if s.id is null then return null; end if;   -- pas un billet de voyage
  if s.status = 'used' then return jsonb_build_object('ok', false, 'message', 'Billet déjà utilisé'); end if;
  if s.status <> 'issued' then return jsonb_build_object('ok', false, 'message', 'Billet non valide'); end if;
  if s.mode <> v.mode then return jsonb_build_object('ok', false, 'message', 'Billet pour un autre mode (' || s.mode || ')'); end if;
  if now() not between s.departs_at - interval '3 hours' and s.arrives_at + interval '3 hours' then
    return jsonb_build_object('ok', false, 'message', 'Billet hors horaire (départ ' || to_char(s.departs_at at time zone 'Africa/Brazzaville', 'DD/MM HH24:MI') || ')');
  end if;
  if s.trip_id is not null then
    select * into t from trips where id = s.trip_id;
    if t.vehicle_id is not null and t.vehicle_id <> v.id then
      return jsonb_build_object('ok', false, 'message', 'Mauvais véhicule pour ce départ');
    end if;
  end if;
  update booking_segments set status = 'used', validated_at = now() where id = s.id;
  insert into validations (passenger_id, assignment_id, vehicle_id, line_id, mode, kind)
  values ((select passenger_id from bookings where id = s.booking_id), a.id, v.id, a.line_id, v.mode, 'first');
  update assignments set passengers = passengers + 1 where id = a.id;
  return jsonb_build_object('ok', true, 'kind', 'first', 'message',
    'Billet ' || s.ticket_code || coalesce(' · place ' || s.seat_no, '') || coalesce(' · bagage ' || s.baggage_kg || ' kg', ''));
end $$;

-- validate_go_pass reconnaît aussi les billets d'étape
create or replace function validate_any(p_code text, p_assignment uuid, p_stop uuid default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare r jsonb;
begin
  r := validate_segment(p_code, p_assignment);
  if r is not null then return r; end if;
  return validate_go_pass(p_code, p_assignment, p_stop);
end $$;

-- Paiement confirmé : réservation émise
create or replace function on_booking_paid() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
begin
  if new.purpose = 'booking' and new.status = 'succeeded' and old.status <> 'succeeded' then
    perform issue_booking(new.reference_id);
  elsif new.purpose = 'booking' and new.status = 'failed' then
    update bookings set status = 'cancelled' where id = new.reference_id;
  end if;
  return new;
end $$;
create trigger payments_booking after update of status on payments for each row execute function on_booking_paid();

-- Génère les départs d'une liaison (horaires quotidiens)
create or replace function generate_trips(p_route uuid, p_from date, p_days int, p_times text[], p_weekdays int[] default '{1,2,3,4,5,6,7}')
returns int language plpgsql security definer set search_path = public, extensions as $$
declare r intercity_routes; d date; tm text; n int := 0; dep timestamptz;
begin
  select * into r from intercity_routes where id = p_route;
  if not is_staff_of(r.company_id) and auth.uid() is not null then raise exception 'Accès refusé'; end if;
  for d in select generate_series(p_from, p_from + p_days - 1, interval '1 day')::date loop
    if not (extract(isodow from d)::int = any (p_weekdays)) then continue; end if;
    foreach tm in array p_times loop
      dep := (d + tm::time) at time zone 'Africa/Brazzaville';
      insert into trips (route_id, departs_at, arrives_at) values (r.id, dep, dep + make_interval(mins => r.duration_min))
      on conflict do nothing;
      if found then n := n + 1; end if;
    end loop;
  end loop;
  return n;
end $$;

-- Manifeste d'un départ (opérateur)
create view v_trip_manifest with (security_invoker = true) as
select s.id, s.trip_id, s.seat_no, s.status, s.ticket_code, s.baggage_kg, c.name as class_name, b.pnr, b.traveller_name,
       b.status as booking_status, s.validated_at
from booking_segments s join bookings b on b.id = s.booking_id left join trip_classes c on c.id = s.class_id
where s.trip_id is not null;

create view v_trips with (security_invoker = true) as
select t.*, r.name as route_name, r.mode, r.company_id, co.name as operator,
       so.name as origin, sd.name as destination,
       (select sum(c.seats) from trip_classes c where c.route_id = r.id) as capacity,
       (select count(*) from booking_segments s join bookings b on b.id = s.booking_id
         where s.trip_id = t.id and s.status <> 'cancelled' and b.status = 'confirmed') as booked
from trips t join intercity_routes r on r.id = t.route_id join companies co on co.id = r.company_id
join stops so on so.id = r.origin_stop join stops sd on sd.id = r.dest_stop;

create view v_routes with (security_invoker = true) as
select r.*, co.name as operator, so.name as origin, sd.name as destination, so.city_id as origin_city, sd.city_id as dest_city,
       (select min(price) from trip_classes c where c.route_id = r.id) as price_from
from intercity_routes r join companies co on co.id = r.company_id
join stops so on so.id = r.origin_stop join stops sd on sd.id = r.dest_stop;

-- Sécurité
alter table intercity_routes enable row level security;
alter table trip_classes enable row level security;
alter table trips enable row level security;
alter table baggage_options enable row level security;
alter table bookings enable row level security;
alter table booking_segments enable row level security;
create policy routes_read on intercity_routes for select using (status = 'active' or is_staff_of(company_id));
create policy routes_staff on intercity_routes for all using (is_staff_of(company_id)) with check (is_staff_of(company_id));
create policy classes_read on trip_classes for select using (true);
create policy classes_staff on trip_classes for all
  using (is_staff_of((select company_id from intercity_routes where id = route_id)))
  with check (is_staff_of((select company_id from intercity_routes where id = route_id)));
create policy trips_read on trips for select using (true);
create policy trips_staff on trips for all
  using (is_staff_of((select company_id from intercity_routes where id = route_id)))
  with check (is_staff_of((select company_id from intercity_routes where id = route_id)));
create policy bag_read on baggage_options for select using (true);
create policy bag_staff on baggage_options for all using (is_staff_of(company_id)) with check (is_staff_of(company_id));
create policy bookings_self on bookings for select using (passenger_id = auth.uid() or is_super_admin());
-- Fonctions intermédiaires (droits du propriétaire) pour éviter la récursion entre règles
create or replace function booking_is_mine(p_booking uuid) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select exists (select 1 from bookings where id = p_booking and passenger_id = auth.uid())
$$;
create or replace function booking_for_operator(p_booking uuid) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select exists (select 1 from booking_segments s where s.booking_id = p_booking and is_staff_of(s.company_id))
$$;
create policy bookings_operator on bookings for select using (booking_for_operator(id));
create policy segments_self on booking_segments for select using (
  booking_is_mine(booking_id) or is_staff_of(company_id) or is_super_admin());

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prosecdef
  loop execute format('revoke execute on function %s from public, anon', f.sig); end loop;
end $$;
revoke execute on function on_booking_paid() from authenticated;
revoke execute on function issue_booking(uuid) from authenticated;
grant execute on function my_company(), is_super_admin(), is_staff_of(uuid), is_admin_of(uuid), operates_city(uuid) to anon;
grant execute on function device_hello(text, text), kiosk_order_taxi(text, int, text, double precision, double precision, text, text, boolean),
  kiosk_status(text), kiosk_cancel(text, uuid), tpe_pending(text), device_validate(text, text),
  tablet_playlist(text, double precision, double precision), tablet_log(text, uuid[], double precision, double precision),
  avi_board(uuid), search_trips(uuid, uuid, date), trip_seats(uuid), seats_left(uuid, uuid), nearest_city(double precision, double precision)
to anon, authenticated;
grant execute on function booking_is_mine(uuid), booking_for_operator(uuid) to authenticated;
grant execute on function plan_journey(text, double precision, double precision, text, double precision, double precision, date, transport_mode, transport_mode),
  book_journey(text, double precision, double precision, text, double precision, double precision, uuid, uuid, transport_mode, transport_mode, uuid, text, text),
  request_segment_ride(uuid), validate_segment(text, uuid), validate_any(text, uuid, uuid),
  generate_trips(uuid, date, int, text[], int[]), urban_leg(uuid, transport_mode, text, double precision, double precision, text, double precision, double precision, timestamptz)
to authenticated;

-- Le valideur fixe accepte aussi les billets d'étape
create or replace function device_validate(p_token text, p_code text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare d devices; a assignments;
begin
  d := device_auth(p_token);
  if d.type not in ('validator', 'ticket_reader') then raise exception 'Appareil non valideur'; end if;
  select * into a from assignments where vehicle_id = d.vehicle_id and status = 'in_progress' order by started_at desc limit 1;
  if a.id is null then return jsonb_build_object('ok', false, 'message', 'Véhicule hors service'); end if;
  perform set_config('request.jwt.claim.sub', a.driver_id::text, true);
  return validate_any(p_code, a.id, d.stop_id);
end $$;
grant execute on function device_validate(text, text) to anon, authenticated;

-- Le chauffeur suit l'encaissement lancé sur le TPE de son véhicule
create policy payments_driver on payments for select
  using (assignment_id in (select id from assignments where driver_id = auth.uid()));
