-- =====================================================================
-- Gares intermédiaires des grandes lignes (CFCO) : réservation entre deux gares quelconques,
-- dans les deux sens ; horaire de chaque gare et prix au prorata des points kilométriques.
-- =====================================================================
create table if not exists intercity_route_stops (
  route_id uuid not null references intercity_routes(id) on delete cascade,
  seq      int not null,
  stop_id  uuid not null references stops(id) on delete cascade,
  pk_km    numeric(7,1) not null,
  minutes  int not null,
  primary key (route_id, seq)
);
alter table intercity_route_stops enable row level security;
drop policy if exists irs_read on intercity_route_stops;
create policy irs_read on intercity_route_stops for select using (true);
drop policy if exists irs_admin on intercity_route_stops;
create policy irs_admin on intercity_route_stops for all using (is_super_admin()) with check (is_super_admin());
grant select on intercity_route_stops to anon, authenticated;
drop function if exists search_trips(uuid, uuid, date);
create or replace function search_trips(p_from_city uuid, p_to_city uuid, p_date date,
    p_from_lat double precision default null, p_from_lng double precision default null,
    p_to_lat double precision default null, p_to_lng double precision default null)
returns table (trip_id uuid, route_id uuid, operator text, company_id uuid, mode transport_mode,
               origin text, destination text, departs_at timestamptz, arrives_at timestamptz, duration_min int,
               class_id uuid, class_code text, class_name text, price numeric, seats_left int, baggage_included_kg int,
               checkin_min int, from_stop uuid, to_stop uuid)
language sql stable security definer set search_path = public, extensions as $$
  with pairs as (
    -- lignes avec gares intermédiaires : toute paire de gares dans le sens de la marche
    select r.id as rid, a.stop_id as fs, b.stop_id as ts, a.minutes as ma, b.minutes as mb, b.pk_km - a.pk_km as seg,
           (sa.lat - coalesce(p_from_lat, sa.lat))^2 + (sa.lng - coalesce(p_from_lng, sa.lng))^2
         + (sb.lat - coalesce(p_to_lat, sb.lat))^2 + (sb.lng - coalesce(p_to_lng, sb.lng))^2 as dist
    from intercity_routes r join intercity_route_stops a on a.route_id = r.id
    join intercity_route_stops b on b.route_id = r.id and b.seq > a.seq
    join stops sa on sa.id = a.stop_id join stops sb on sb.id = b.stop_id
    where sa.city_id = p_from_city and sb.city_id = p_to_city
    union all
    -- lignes directes (origine → destination)
    select r.id, r.origin_stop, r.dest_stop, 0, r.duration_min, r.distance_km, 0
    from intercity_routes r join stops so on so.id = r.origin_stop join stops sd on sd.id = r.dest_stop
    where so.city_id = p_from_city and sd.city_id = p_to_city
      and not exists (select 1 from intercity_route_stops x where x.route_id = r.id)
  ), best as (
    select distinct on (rid) * from pairs order by rid, dist, seg desc
  )
  select t.id, r.id, co.name, co.id, r.mode, so.name, sd.name,
         t.departs_at + make_interval(mins => p.ma), t.departs_at + make_interval(mins => p.mb), (p.mb - p.ma)::int,
         c.id, c.code, c.name,
         case when p.seg >= r.distance_km then c.price else greatest(1000, round(c.price * p.seg / r.distance_km / 50) * 50) end,
         seats_left(t.id, c.id), c.baggage_included_kg, r.checkin_min, p.fs, p.ts
  from best p join intercity_routes r on r.id = p.rid join companies co on co.id = r.company_id
  join stops so on so.id = p.fs join stops sd on sd.id = p.ts
  join trips t on t.route_id = r.id join trip_classes c on c.route_id = r.id
  where r.status = 'active' and co.status = 'active' and t.status in ('scheduled', 'boarding')
    and ((t.departs_at + make_interval(mins => p.ma)) at time zone 'Africa/Brazzaville')::date = p_date
    and t.departs_at + make_interval(mins => p.ma) > now()
  order by 14, 8
$$;
grant execute on function search_trips(uuid, uuid, date, double precision, double precision, double precision, double precision) to anon, authenticated;

-- Planificateur et réservation : gares de montée et de descente choisies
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
  for t in select * from search_trips(c1, c2, p_date, p_from_lat, p_from_lng, p_to_lat, p_to_lng) loop
    select s.* into os from stops s where s.id = t.from_stop;
    select s.* into ds from stops s where s.id = t.to_stop;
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
  -- départ d'une gare intermédiaire : le train peut y passer le lendemain de son départ
  select x into it from jsonb_array_elements(plan_journey(p_from_label, p_from_lat, p_from_lng, p_to_label, p_to_lat, p_to_lng,
                                                            dt, p_first_mode, p_last_mode)
                                           || plan_journey(p_from_label, p_from_lat, p_from_lng, p_to_label, p_to_lat, p_to_lng,
                                                            dt + 1, p_first_mode, p_last_mode)) x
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


-- Fonctions internes (déclencheurs, aide) : non appelables depuis l'API
revoke execute on function ad_needs_review(), notify_on_ride(), notify_on_payout(), device_city(devices) from public, anon, authenticated;
