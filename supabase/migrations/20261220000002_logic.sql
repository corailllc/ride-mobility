-- =====================================================================
-- Fonctions métier partagées par les 4 applications
-- =====================================================================

-- ---------------------------------------------------------------------
-- Identité de l'utilisateur courant
-- ---------------------------------------------------------------------
create or replace function my_role() returns app_role
language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid()
$$;

create or replace function my_company() returns uuid
language sql stable security definer set search_path = public as $$
  select company_id from profiles where id = auth.uid()
$$;

create or replace function is_super_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'super_admin' from profiles where id = auth.uid()), false)
$$;

-- Personnel d'une compagnie (admin ou régulateur) ou super admin
create or replace function is_staff_of(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_super_admin() or exists (
    select 1 from profiles
    where id = auth.uid() and company_id = cid and role in ('company_admin', 'dispatcher'))
$$;

create or replace function is_admin_of(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_super_admin() or exists (
    select 1 from profiles
    where id = auth.uid() and company_id = cid and role = 'company_admin')
$$;

-- La compagnie de l'utilisateur exploite-t-elle cette ville ?
create or replace function operates_city(cid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_super_admin() or exists (
    select 1 from company_cities cc join profiles p on p.company_id = cc.company_id
    where p.id = auth.uid() and p.role in ('company_admin', 'dispatcher') and cc.city_id = cid)
$$;

-- ---------------------------------------------------------------------
-- Création automatique du profil voyageur et de son Go Pass
-- ---------------------------------------------------------------------
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, role, full_name, phone)
  values (new.id, 'passenger',
          new.raw_user_meta_data ->> 'full_name',
          coalesce(new.phone, new.raw_user_meta_data ->> 'phone'))
  on conflict (id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users for each row execute function handle_new_user();

create or replace function handle_new_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.role = 'passenger' then
    insert into go_passes (passenger_id) values (new.id) on conflict do nothing;
  end if;
  return new;
end $$;

create trigger on_profile_created
  after insert on profiles for each row execute function handle_new_profile();

-- Un utilisateur ne peut pas changer lui-même son rôle ou sa compagnie
create or replace function protect_profile_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.role is distinct from old.role or new.company_id is distinct from old.company_id)
     and auth.uid() is not null
     and not is_super_admin()
     and not (is_admin_of(old.company_id) and new.company_id = old.company_id
              and new.role in ('dispatcher', 'driver') and old.role in ('dispatcher', 'driver'))
  then
    raise exception 'Changement de rôle ou de compagnie non autorisé';
  end if;
  return new;
end $$;

create trigger profiles_protect_role
  before update on profiles for each row execute function protect_profile_role();

-- Une compagnie qui crée une ville l'exploite automatiquement
create or replace function link_city_creator() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.created_by_company is not null then
    insert into company_cities values (new.created_by_company, new.id) on conflict do nothing;
  end if;
  return new;
end $$;

create trigger cities_link_creator
  after insert on cities for each row execute function link_city_creator();

-- ---------------------------------------------------------------------
-- Tarification
-- ---------------------------------------------------------------------
-- Règle applicable : celle de la compagnie si elle existe, sinon celle de la ville.
create or replace function fare_policy_for(p_city uuid, p_company uuid, p_mode transport_mode)
returns fare_policies
language sql stable security definer set search_path = public as $$
  select * from fare_policies
  where city_id = p_city and mode = p_mode and status = 'active'
    and (company_id = p_company or company_id is null)
    and valid_from <= current_date and (valid_to is null or valid_to >= current_date)
  order by (company_id is null), valid_from desc
  limit 1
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
                  round(f.base_amount + f.per_km * coalesce(p_km, 0) + f.per_minute * coalesce(p_minutes, 0)));
end $$;

-- ---------------------------------------------------------------------
-- Paiements Corail Pay
-- ---------------------------------------------------------------------
-- Étape 1 (app client) : crée l'intention de paiement. L'Edge Function
-- corail-pay-checkout transmet ensuite l'intention à Corail Pay.
create or replace function create_payment_intent(p_purpose payment_purpose, p_city uuid,
                                                 p_company uuid default null,
                                                 p_product uuid default null,
                                                 p_ride uuid default null)
returns payments
language plpgsql security definer set search_path = public as $$
declare
  v_amount numeric; v_currency char(3); v_window int; v_meta jsonb; v_pay payments;
  v_company uuid := p_company;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  select c.currency_code into v_currency
    from cities ci join countries c on c.id = ci.country_id where ci.id = p_city;
  if v_currency is null then raise exception 'Ville inconnue'; end if;

  if p_purpose = 'ticket' then
    v_amount := quote_fare(p_city, v_company, 'bus');
    v_window := (fare_policy_for(p_city, v_company, 'bus')).transfer_window_min;
    v_meta := jsonb_build_object('city_id', p_city, 'transfer_window_min', v_window);
  elsif p_purpose = 'pass' then
    select price, company_id into v_amount, v_company
      from pass_products where id = p_product and status = 'active';
    if v_amount is null then raise exception 'Abonnement introuvable'; end if;
    v_meta := jsonb_build_object('city_id', p_city, 'product_id', p_product);
  elsif p_purpose = 'ride' then
    select quoted_amount, company_id into v_amount, v_company
      from ride_requests where id = p_ride and passenger_id = auth.uid();
    if v_amount is null then raise exception 'Course introuvable'; end if;
    v_meta := jsonb_build_object('city_id', p_city, 'ride_id', p_ride);
  else
    raise exception 'Motif de paiement non pris en charge';
  end if;

  insert into payments (company_id, passenger_id, amount, currency, purpose, reference_id, metadata)
  values (v_company, auth.uid(), v_amount, v_currency, p_purpose, coalesce(p_product, p_ride), v_meta)
  returning * into v_pay;
  return v_pay;
end $$;

-- Étape 2 (webhook Corail Pay, clé de service uniquement) : confirme le
-- paiement et délivre le billet, l'abonnement ou règle la course.
create or replace function confirm_payment(p_payment uuid, p_provider_ref text, p_success boolean)
returns payments
language plpgsql security definer set search_path = public as $$
declare v_pay payments; v_days int; v_ticket uuid;
begin
  select * into v_pay from payments where id = p_payment for update;
  if v_pay.id is null then raise exception 'Paiement inconnu'; end if;
  if v_pay.status <> 'pending' then return v_pay; end if;  -- idempotent

  if not p_success then
    update payments set status = 'failed', provider_ref = p_provider_ref where id = p_payment
    returning * into v_pay;
    return v_pay;
  end if;

  update payments set status = 'succeeded', provider_ref = p_provider_ref, confirmed_at = now()
  where id = p_payment returning * into v_pay;

  if v_pay.purpose = 'ticket' then
    insert into tickets (passenger_id, city_id, company_id, amount, currency, transfer_window_min, payment_id)
    values (v_pay.passenger_id, (v_pay.metadata ->> 'city_id')::uuid, v_pay.company_id, v_pay.amount,
            v_pay.currency, (v_pay.metadata ->> 'transfer_window_min')::int, v_pay.id)
    returning id into v_ticket;
    update payments set reference_id = v_ticket where id = v_pay.id returning * into v_pay;
  elsif v_pay.purpose = 'pass' then
    select duration_days into v_days from pass_products where id = v_pay.reference_id;
    insert into passenger_passes (passenger_id, product_id, ends_at, status, payment_id)
    values (v_pay.passenger_id, v_pay.reference_id, now() + make_interval(days => v_days), 'active', v_pay.id);
  elsif v_pay.purpose = 'ride' then
    update ride_requests set payment_id = v_pay.id where id = v_pay.reference_id;
  end if;

  insert into audit_log (action, entity, entity_id, detail)
  values ('payment_confirmed', 'payments', v_pay.id, jsonb_build_object('provider_ref', p_provider_ref));
  return v_pay;
end $$;

revoke execute on function confirm_payment(uuid, text, boolean) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Validation du Go Pass (valideur ou app chauffeur)
-- Ordre : abonnement actif > correspondance dans la franchise > nouveau billet.
-- ---------------------------------------------------------------------
create or replace function validate_go_pass(p_qr_token text, p_assignment uuid, p_stop uuid default null)
returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a assignments; l lines; v vehicles; pax uuid; pp passenger_passes; t tickets; v_city uuid;
begin
  select * into a from assignments where id = p_assignment;
  if a.id is null or a.driver_id <> auth.uid() or a.status <> 'in_progress' then
    return jsonb_build_object('ok', false, 'message', 'Service non démarré');
  end if;
  select * into v from vehicles where id = a.vehicle_id;
  select * into l from lines where id = a.line_id;
  v_city := coalesce(l.city_id, v.city_id);

  select passenger_id into pax from go_passes where qr_token = p_qr_token and status = 'active';
  if pax is null then
    return jsonb_build_object('ok', false, 'message', 'Go Pass inconnu ou suspendu');
  end if;

  -- 1. Abonnement
  select pp2.* into pp from passenger_passes pp2 join pass_products pr on pr.id = pp2.product_id
  where pp2.passenger_id = pax and pp2.status = 'active' and now() between pp2.starts_at and pp2.ends_at
    and pr.city_id = v_city and v.mode = any (pr.modes)
  order by pp2.ends_at desc limit 1;
  if pp.id is not null then
    insert into validations (passenger_id, pass_id, assignment_id, vehicle_id, line_id, stop_id, mode, kind)
    values (pax, pp.id, a.id, v.id, l.id, p_stop, v.mode, 'pass');
    update assignments set passengers = passengers + 1 where id = a.id;
    return jsonb_build_object('ok', true, 'kind', 'pass', 'message', 'Abonnement valide',
                              'valid_until', pp.ends_at);
  end if;

  -- 2. Correspondance gratuite dans la fenêtre du billet en cours
  select * into t from tickets
  where passenger_id = pax and city_id = v_city and status = 'active' and window_ends_at > now()
  order by window_ends_at desc limit 1;
  if t.id is not null then
    insert into validations (passenger_id, ticket_id, assignment_id, vehicle_id, line_id, stop_id, mode, kind)
    values (pax, t.id, a.id, v.id, l.id, p_stop, v.mode, 'transfer');
    update assignments set passengers = passengers + 1 where id = a.id;
    return jsonb_build_object('ok', true, 'kind', 'transfer', 'message', 'Correspondance incluse',
                              'window_ends_at', t.window_ends_at);
  end if;

  -- 3. Premier usage d'un billet payé : ouvre la franchise
  select * into t from tickets
  where passenger_id = pax and city_id = v_city and status = 'paid'
  order by created_at limit 1 for update;
  if t.id is not null then
    update tickets set status = 'active', first_validated_at = now(),
                       window_ends_at = now() + make_interval(mins => transfer_window_min)
    where id = t.id returning * into t;
    insert into validations (passenger_id, ticket_id, assignment_id, vehicle_id, line_id, stop_id, mode, kind)
    values (pax, t.id, a.id, v.id, l.id, p_stop, v.mode, 'first');
    update assignments set passengers = passengers + 1 where id = a.id;
    return jsonb_build_object('ok', true, 'kind', 'first', 'message', 'Billet validé',
                              'window_ends_at', t.window_ends_at);
  end if;

  return jsonb_build_object('ok', false, 'message', 'Aucun titre valide : achat requis');
end $$;

-- Billets dont la franchise est terminée
create or replace function expire_tickets() returns int
language sql security definer set search_path = public as $$
  with x as (update tickets set status = 'expired'
             where status = 'active' and window_ends_at <= now() returning 1)
  select count(*)::int from x
$$;
revoke execute on function expire_tickets() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- App chauffeur
-- ---------------------------------------------------------------------
create or replace function start_assignment(p_assignment uuid) returns assignments
language plpgsql security definer set search_path = public as $$
declare a assignments;
begin
  update assignments set status = 'in_progress', started_at = now()
  where id = p_assignment and driver_id = auth.uid() and status = 'planned'
  returning * into a;
  if a.id is null then raise exception 'Service introuvable ou déjà démarré'; end if;
  update vehicles set status = 'in_service' where id = a.vehicle_id;
  return a;
end $$;

create or replace function end_assignment(p_assignment uuid) returns assignments
language plpgsql security definer set search_path = public as $$
declare a assignments;
begin
  update assignments set status = 'completed', ended_at = now()
  where id = p_assignment and driver_id = auth.uid() and status = 'in_progress'
  returning * into a;
  if a.id is null then raise exception 'Service introuvable ou non démarré'; end if;
  update vehicles set status = 'available' where id = a.vehicle_id;
  return a;
end $$;

create or replace function report_position(p_vehicle uuid, p_lat double precision,
                                           p_lng double precision, p_battery int default null)
returns void
language plpgsql security definer set search_path = public as $$
begin
  update vehicles set last_lat = p_lat, last_lng = p_lng, last_seen_at = now(),
                      battery_pct = coalesce(p_battery, battery_pct)
  where id = p_vehicle and exists (
    select 1 from assignments where vehicle_id = p_vehicle and driver_id = auth.uid()
      and status = 'in_progress');
end $$;

-- ---------------------------------------------------------------------
-- Courses à la demande (taxi, scooter)
-- ---------------------------------------------------------------------
create or replace function km_between(lat1 double precision, lng1 double precision,
                                      lat2 double precision, lng2 double precision)
returns numeric language sql immutable as $$
  select round((2 * 6371 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2))))::numeric * 1.3, 2)
$$;  -- ×1,3 : détour moyen par la route

create or replace function request_ride(p_city uuid, p_mode transport_mode,
    p_pickup_label text, p_pickup_lat double precision, p_pickup_lng double precision,
    p_dropoff_label text, p_dropoff_lat double precision, p_dropoff_lng double precision)
returns ride_requests
language plpgsql security definer set search_path = public as $$
declare r ride_requests; v_km numeric;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  if p_mode not in ('taxi', 'scooter') then raise exception 'Mode non disponible à la demande'; end if;
  v_km := km_between(p_pickup_lat, p_pickup_lng, p_dropoff_lat, p_dropoff_lng);
  insert into ride_requests (city_id, passenger_id, mode, pickup_label, pickup_lat, pickup_lng,
                             dropoff_label, dropoff_lat, dropoff_lng, distance_km, quoted_amount)
  values (p_city, auth.uid(), p_mode, p_pickup_label, p_pickup_lat, p_pickup_lng,
          p_dropoff_label, p_dropoff_lat, p_dropoff_lng, v_km,
          quote_fare(p_city, null, p_mode, v_km, v_km * 2.5))
  returning * into r;
  return r;
end $$;

create or replace function accept_ride(p_ride uuid, p_assignment uuid) returns ride_requests
language plpgsql security definer set search_path = public as $$
declare r ride_requests; a assignments; v vehicles;
begin
  select * into a from assignments where id = p_assignment and driver_id = auth.uid() and status = 'in_progress';
  if a.id is null then raise exception 'Démarrez votre service avant d’accepter une course'; end if;
  select * into v from vehicles where id = a.vehicle_id;
  update ride_requests set status = 'accepted', driver_id = auth.uid(), vehicle_id = v.id,
                           company_id = a.company_id, accepted_at = now()
  where id = p_ride and status = 'requested' and mode = v.mode
    and city_id in (select city_id from company_cities where company_id = a.company_id)
  returning * into r;
  if r.id is null then raise exception 'Course déjà prise ou hors de votre zone'; end if;
  return r;
end $$;

create or replace function advance_ride(p_ride uuid, p_status ride_status) returns ride_requests
language plpgsql security definer set search_path = public as $$
declare r ride_requests;
begin
  if p_status not in ('arrived', 'in_progress', 'completed', 'cancelled') then
    raise exception 'Statut non autorisé';
  end if;
  update ride_requests set status = p_status,
         completed_at = case when p_status = 'completed' then now() else completed_at end
  where id = p_ride and driver_id = auth.uid() and status not in ('completed', 'cancelled')
  returning * into r;
  if r.id is null then raise exception 'Course introuvable'; end if;
  return r;
end $$;

create or replace function cancel_my_ride(p_ride uuid) returns ride_requests
language plpgsql security definer set search_path = public as $$
declare r ride_requests;
begin
  update ride_requests set status = 'cancelled'
  where id = p_ride and passenger_id = auth.uid() and status in ('requested', 'accepted')
  returning * into r;
  if r.id is null then raise exception 'Course non annulable'; end if;
  return r;
end $$;

-- ---------------------------------------------------------------------
-- Tableau de bord compagnie
-- ---------------------------------------------------------------------
create or replace function company_kpis(p_company uuid, p_day date default current_date)
returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_staff_of(p_company) then raise exception 'Accès refusé'; end if;
  return jsonb_build_object(
    'revenue', coalesce((select sum(amount) from payments
                          where company_id = p_company and status = 'succeeded'
                            and confirmed_at::date = p_day), 0),
    'validations', (select count(*) from validations va join assignments a on a.id = va.assignment_id
                     where a.company_id = p_company and va.validated_at::date = p_day),
    'vehicles_in_service', (select count(*) from vehicles where company_id = p_company and status = 'in_service'),
    'vehicles_total', (select count(*) from vehicles where company_id = p_company),
    'assignments_today', (select count(*) from assignments where company_id = p_company and starts_at::date = p_day),
    'rides_waiting', (select count(*) from ride_requests r
                       where r.status = 'requested'
                         and r.city_id in (select city_id from company_cities where company_id = p_company))
  );
end $$;

-- Itinéraire simple : lignes desservant deux arrêts, dans le bon sens
create or replace function find_routes(p_from uuid, p_to uuid)
returns table (line_id uuid, code text, name text, mode transport_mode, color text,
               km numeric, minutes int, stops_count int)
language sql stable security definer set search_path = public as $$
  select l.id, l.code, l.name, l.mode, l.color,
         abs(b.km - a.km), abs(b.minutes - a.minutes), abs(b.seq - a.seq)
  from line_stops a join line_stops b on a.line_id = b.line_id
  join lines l on l.id = a.line_id
  where a.stop_id = p_from and b.stop_id = p_to and l.status = 'active'
  order by abs(b.minutes - a.minutes)
$$;
