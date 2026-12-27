-- =====================================================================
-- Corrections de l'audit (sécurité, argent, cohérence)
-- =====================================================================

-- 1. Pourboire : il n'est crédité au chauffeur qu'une fois réellement payé par le voyageur
create or replace function rate_driver(p_ride uuid, p_stars int, p_tip numeric default 0) returns void
language plpgsql security definer set search_path = public as $$
declare r ride_requests;
begin
  if p_stars not between 1 and 5 then raise exception 'Note de 1 à 5'; end if;
  if coalesce(p_tip, 0) <> 0 then raise exception 'Le pourboire se règle avec Corail Pay (tip_driver)'; end if;
  update ride_requests set driver_rating = p_stars
   where id = p_ride and passenger_id = auth.uid() and status = 'completed' and driver_rating is null returning * into r;
  if r.id is null then raise exception 'Course introuvable ou déjà notée'; end if;
  update drivers set rating = (select round(avg(driver_rating)::numeric, 2) from ride_requests where driver_id = r.driver_id and driver_rating is not null)
   where id = r.driver_id;
end $$;

create or replace function tip_driver(p_ride uuid, p_amount numeric) returns payments
language plpgsql security definer set search_path = public as $$
declare r ride_requests; p payments;
begin
  select * into r from ride_requests where id = p_ride and passenger_id = auth.uid() and status = 'completed';
  if r.id is null then raise exception 'Course introuvable'; end if;
  if coalesce(p_amount, 0) <= 0 or p_amount > greatest(r.quoted_amount, 1) then raise exception 'Pourboire entre 1 et le prix de la course'; end if;
  insert into payments (company_id, passenger_id, amount, currency, purpose, metadata)
  values (r.company_id, auth.uid(), money_round(p_amount, city_currency(r.city_id)), city_currency(r.city_id), 'ride',
          jsonb_build_object('tip_ride', r.id, 'city_id', r.city_id))
  returning * into p;
  return p;
end $$;

create or replace function credit_tip() returns trigger
language plpgsql security definer set search_path = public as $$
declare r ride_requests;
begin
  if new.status <> 'succeeded' or old.status = 'succeeded' or not (new.metadata ? 'tip_ride') then return new; end if;
  update ride_requests set tip = tip + new.amount where id = (new.metadata ->> 'tip_ride')::uuid returning * into r;
  if r.driver_id is not null then
    insert into driver_earnings (driver_id, company_id, kind, label, gross, platform_fee, net, currency)
    values (r.driver_id, coalesce(r.company_id, (select company_id from drivers where id = r.driver_id)), 'bonus',
            'Pourboire · ' || coalesce(r.pickup_label, '') || ' → ' || coalesce(r.dropoff_label, ''), new.amount, 0, new.amount, new.currency);
  end if;
  return new;
end $$;
create or replace trigger payment_tip after update of status on payments for each row execute function credit_tip();

-- 2. Virements : jamais payés deux fois, jamais remis en attente sans compte Corail Pay
create or replace function mark_payout(p_payout uuid, p_status text, p_ref text default null) returns driver_payouts
language plpgsql security definer set search_path = public as $$
declare po driver_payouts;
begin
  select * into po from driver_payouts where id = p_payout for update;
  if po.id is null then raise exception 'Virement introuvable'; end if;
  if coalesce(auth.role(), '') <> 'service_role' and not coalesce(is_admin_of(po.company_id), false) then raise exception 'Accès refusé'; end if;
  if p_status not in ('sent', 'failed', 'pending') then raise exception 'Statut inconnu'; end if;
  if po.status = 'sent' then raise exception 'Virement déjà envoyé'; end if;
  if p_status = 'pending' and po.account is null then raise exception 'Compte Corail Pay manquant'; end if;
  update driver_payouts set status = p_status, provider_ref = coalesce(p_ref, provider_ref),
         sent_at = case when p_status = 'sent' then now() else sent_at end where id = p_payout returning * into po;
  if p_status = 'failed' then update driver_earnings set payout_id = null where payout_id = p_payout; end if;
  return po;
end $$;

-- 3. Annonces : seule l'administration valide ; toute modification par un non-administrateur repasse en validation
create or replace function ad_needs_review() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not is_admin_of(new.company_id) then
    if tg_op = 'UPDATE' and new.approval is distinct from old.approval and new.approval <> 'pending' then
      raise exception 'Validation réservée à l’administrateur';
    end if;
    new.approval := 'pending'; new.rejection_reason := null;
  end if;
  return new;
end $$;
create or replace trigger ad_review before insert or update on ad_campaigns for each row execute function ad_needs_review();

-- 4. Équipements : un administrateur n'affecte un appareil qu'à ses propres véhicules, partenaires et stations
create or replace function device_target_ok(p_company uuid, p_vehicle uuid, p_stop uuid, p_client uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select (p_vehicle is null or exists (select 1 from vehicles where id = p_vehicle and company_id = p_company))
     and (p_client is null or exists (select 1 from clients where id = p_client and company_id = p_company))
     and (p_stop is null or exists (select 1 from stops s join company_cities cc on cc.city_id = s.city_id where s.id = p_stop and cc.company_id = p_company))
$$;
create or replace function create_device(p_company uuid, p_type device_type, p_label text,
    p_vehicle uuid default null, p_stop uuid default null, p_client uuid default null, p_serial text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare tok text := encode(gen_random_bytes(18), 'hex'); d devices;
begin
  if not is_admin_of(p_company) then raise exception 'Accès refusé'; end if;
  if not device_target_ok(p_company, p_vehicle, p_stop, p_client) then raise exception 'Affectation hors compagnie'; end if;
  insert into devices (company_id, type, label, vehicle_id, stop_id, client_id, serial, token_hash)
  values (p_company, p_type, p_label, p_vehicle, p_stop, p_client, p_serial, encode(digest(tok, 'sha256'), 'hex'))
  returning * into d;
  return jsonb_build_object('id', d.id, 'token', tok);
end $$;
alter policy devices_admin on devices using (is_admin_of(company_id))
  with check (is_admin_of(company_id) and device_target_ok(company_id, vehicle_id, stop_id, client_id));

-- 7. Fonctions internes non appelables depuis l'API
revoke execute on function company_currency(uuid), pay_rule_for(uuid, transport_mode, text) from public, anon;
revoke execute on function earn_on_ride(), earn_on_service(), credit_tip(), device_target_ok(uuid, uuid, uuid, uuid) from public, anon, authenticated;

-- 8. Course : étapes dans l'ordre (pas de « terminée » sans prise en charge) ; taxi : demandes de la ville du véhicule
create or replace function advance_ride(p_ride uuid, p_status ride_status) returns ride_requests
language plpgsql security definer set search_path = public as $$
declare r ride_requests;
begin
  if p_status not in ('arrived', 'in_progress', 'completed', 'cancelled') then raise exception 'Statut non autorisé'; end if;
  update ride_requests set status = p_status,
         completed_at = case when p_status = 'completed' then now() else completed_at end
  where id = p_ride and driver_id = auth.uid()
    and (status::text, p_status::text) in (('accepted', 'arrived'), ('arrived', 'in_progress'), ('in_progress', 'completed'),
                                            ('accepted', 'cancelled'), ('arrived', 'cancelled'))
  returning * into r;
  if r.id is null then raise exception 'Étape impossible pour cette course'; end if;
  return r;
end $$;

create or replace function accept_ride(p_ride uuid, p_assignment uuid, p_eta_min int default null) returns ride_requests
language plpgsql security definer set search_path = public, extensions as $$
declare r ride_requests; a assignments; v vehicles;
begin
  select * into a from assignments where id = p_assignment and driver_id = auth.uid() and status = 'in_progress';
  if a.id is null then raise exception 'Démarrez votre service avant d’accepter une course'; end if;
  select * into v from vehicles where id = a.vehicle_id;
  update ride_requests set status = 'accepted', driver_id = auth.uid(), vehicle_id = v.id,
         company_id = a.company_id, accepted_at = now(),
         eta_min = coalesce(p_eta_min, case when v.last_lat is null then 8
                   else greatest(2, round(km_between(v.last_lat, v.last_lng, pickup_lat, pickup_lng) * 2.5)::int) end)
  where id = p_ride and status = 'requested' and mode = v.mode
    and (case when v.city_id is not null then city_id = v.city_id
              else city_id in (select city_id from company_cities where company_id = a.company_id) end)
  returning * into r;
  if r.id is null then raise exception 'Course déjà prise ou hors de votre ville'; end if;
  return r;
end $$;

-- 10. Le plafond du tarif (max_amount) s'applique aussi côté serveur
create or replace function quote_fare(p_city uuid, p_company uuid, p_mode transport_mode,
                                      p_km numeric default 0, p_minutes numeric default 0)
returns numeric
language plpgsql stable security definer set search_path = public as $$
declare f fare_policies;
begin
  f := fare_policy_for(p_city, p_company, p_mode);
  if f.id is null then raise exception 'Aucun tarif actif pour le mode % dans cette ville', p_mode; end if;
  if f.fare_type = 'flat' then return f.base_amount; end if;
  return least(coalesce(f.max_amount, 'infinity'::numeric), greatest(f.min_amount,
                  money_round(f.base_amount + f.per_km * coalesce(p_km, 0) + f.per_minute * coalesce(p_minutes, 0), city_currency(p_city))));
end $$;

-- 12. Arrêts et correspondances partagés : une compagnie ne modifie ni ne supprime un arrêt utilisé par une autre
create or replace function stop_editable(p_stop uuid, p_city uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_super_admin() or (operates_city(p_city) and not exists (
    select 1 from line_stops ls join lines l on l.id = ls.line_id where ls.stop_id = p_stop and l.company_id is distinct from my_company()))
$$;
-- règles restrictives ajoutées à stops_write : on ne modifie ni ne supprime un arrêt partagé avec une autre compagnie
create policy stops_update_guard on stops as restrictive for update using (stop_editable(id, city_id));
create policy stops_delete_guard on stops as restrictive for delete using (stop_editable(id, city_id));
revoke execute on function stop_editable(uuid, uuid) from public, anon;

-- 13. Audience marketing : seulement les voyageurs qui ont voyagé avec la compagnie, et pour ses administrateurs
create or replace function marketing_audience(p_company uuid) returns table (email text, full_name text, city text, trips bigint, last_trip timestamptz)
language sql stable security definer set search_path = public, extensions as $$
  select p.email, p.full_name, ci.name, count(va.id), max(va.validated_at)
  from profiles p
  left join cities ci on ci.id = p.city_id
  left join validations va on va.passenger_id = p.id
       and va.assignment_id in (select id from assignments where company_id = p_company)
  where is_admin_of(p_company) and p.role = 'passenger' and p.marketing_opt_in and p.email is not null
    and (exists (select 1 from validations x join assignments a on a.id = x.assignment_id where x.passenger_id = p.id and a.company_id = p_company)
         or exists (select 1 from ride_requests r where r.passenger_id = p.id and r.company_id = p_company))
  group by p.email, p.full_name, ci.name
$$;

-- 14. Factures : réservées aux administrateurs de la compagnie
create or replace function recompute_invoice(p_invoice uuid) returns invoices
language plpgsql security definer set search_path = public, extensions as $$
declare i invoices;
begin
  if coalesce(auth.role(), '') <> 'service_role' and not is_admin_of((select company_id from invoices where id = p_invoice)) then raise exception 'Accès refusé'; end if;
  update invoices set total_ht = coalesce((select sum(amount) from invoice_lines where invoice_id = p_invoice), 0)
  where id = p_invoice returning * into i;
  update invoices set total_vat = round(i.total_ht * i.vat_rate / 100), total_ttc = i.total_ht + round(i.total_ht * i.vat_rate / 100)
  where id = p_invoice returning * into i;
  return i;
end $$;

-- 15. Alerte de sécurité : seulement sur une course dont on est le voyageur ou le chauffeur
create or replace function raise_safety_alert(p_kind text, p_lat double precision, p_lng double precision, p_note text default null, p_ride uuid default null)
returns safety_alerts language plpgsql security definer set search_path = public as $$
declare s safety_alerts; v_comp uuid;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  if p_ride is not null and not exists (select 1 from ride_requests where id = p_ride and auth.uid() in (passenger_id, driver_id)) then
    raise exception 'Course inconnue'; end if;
  select company_id into v_comp from drivers where id = auth.uid();
  if v_comp is null and p_ride is not null then
    select coalesce(r.company_id, (select company_id from drivers where id = r.driver_id)) into v_comp from ride_requests r where r.id = p_ride; end if;
  insert into safety_alerts (company_id, user_id, ride_id, kind, lat, lng, note) values (v_comp, auth.uid(), p_ride, coalesce(p_kind, 'sos'), p_lat, p_lng, p_note)
  returning * into s;
  return s;
end $$;

-- Un voyageur ne demande pas une deuxième course tant qu'une autre est en cours
create or replace function one_active_ride() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.passenger_id is not null and new.scheduled_at is null and exists (
     select 1 from ride_requests r where r.passenger_id = new.passenger_id and r.id <> new.id and r.scheduled_at is null
       and r.status in ('requested', 'accepted', 'arrived', 'in_progress') and r.requested_at > now() - interval '6 hours') then
    raise exception 'Vous avez déjà une course en cours';
  end if;
  return new;
end $$;
create or replace trigger ride_one_active before insert on ride_requests for each row execute function one_active_ride();
revoke execute on function one_active_ride() from public, anon, authenticated;

revoke execute on function tip_driver(uuid, numeric) from public, anon;
grant execute on function tip_driver(uuid, numeric) to authenticated;

-- 9. Réservation : une place demandée doit appartenir à la classe achetée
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
  if seat is null or seat not like cls.code || '-%' or trip_seats(p_trip) ? seat then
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
