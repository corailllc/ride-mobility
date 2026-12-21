-- =====================================================================
-- Exploitation avancée :
--  · équipements (valideurs, lecteurs de tickets, TPE, bornes, tablettes, écrans AVI)
--  · bornes de commande de taxi chez les partenaires (hôtels, restaurants…)
--  · paiement par TPE Corail Pay dans tous les modes, tickets papier
--  · indicatifs radio des chauffeurs (format AA-00), positions des taxis
--  · itinéraire routier optionnel pour le prix du taxi
--  · facturation, comptabilité, marketing, régie publicitaire, info trafic / AVI
-- Les appareils s'authentifient avec un jeton (stocké haché) via des fonctions
-- dédiées, sans compte utilisateur.
-- =====================================================================

create type device_type as enum ('validator', 'ticket_reader', 'tpe', 'kiosk', 'tablet', 'avi_screen');
create type payment_channel as enum ('app', 'tpe', 'kiosk', 'cash', 'account');
create type invoice_status as enum ('draft', 'issued', 'paid', 'cancelled');

-- ---------------------------------------------------------------------
-- Indicatifs des chauffeurs (AA-00 : 2 lettres de la compagnie + 2 chiffres)
-- ---------------------------------------------------------------------
alter table companies add column call_prefix char(2);
update companies set call_prefix = upper(left(regexp_replace(name, '[^A-Za-z]', '', 'g'), 2)) where call_prefix is null;
alter table drivers add column call_sign text;
create unique index drivers_call_sign on drivers (company_id, call_sign);

create or replace function assign_call_sign() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare pfx text; n int;
begin
  if new.call_sign is null then
    select coalesce(call_prefix, upper(left(regexp_replace(name, '[^A-Za-z]', '', 'g'), 2))) into pfx
      from companies where id = new.company_id;
    select coalesce(max(nullif(regexp_replace(call_sign, '\D', '', 'g'), '')::int), 0) + 1 into n
      from drivers where company_id = new.company_id;
    new.call_sign := pfx || '-' || lpad(n::text, 2, '0');
  end if;
  return new;
end $$;
create trigger drivers_call_sign before insert on drivers for each row execute function assign_call_sign();

-- ---------------------------------------------------------------------
-- Partenaires (hôtels, restaurants, cliniques…) et clients facturables
-- ---------------------------------------------------------------------
create table clients (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references companies(id) on delete cascade,
  city_id       uuid references cities(id),
  kind          text not null default 'venue' check (kind in ('venue', 'business', 'public', 'advertiser')),
  name          text not null,
  contact_name  text,
  email         text,
  phone         text,
  address       text,
  tax_id        text,
  lat           double precision,
  lng           double precision,
  commission_pct numeric(5,2) not null default 0,   -- reversé au partenaire sur les courses commandées
  on_account    boolean not null default false,     -- courses facturées au partenaire en fin de mois
  status        record_status not null default 'active',
  created_at    timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Équipements
-- ---------------------------------------------------------------------
create table devices (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references companies(id) on delete cascade,
  type          device_type not null,
  label         text not null,
  serial        text,
  vehicle_id    uuid references vehicles(id) on delete set null,
  stop_id       uuid references stops(id) on delete set null,
  client_id     uuid references clients(id) on delete set null,   -- borne chez un partenaire
  token_hash    text unique,
  status        record_status not null default 'active',
  last_seen_at  timestamptz,
  app_version   text,
  settings      jsonb not null default '{}',
  created_at    timestamptz not null default now()
);
create index on devices (company_id, type);

-- Crée un équipement et renvoie son jeton (affiché une seule fois)
create or replace function create_device(p_company uuid, p_type device_type, p_label text,
    p_vehicle uuid default null, p_stop uuid default null, p_client uuid default null, p_serial text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare tok text := encode(gen_random_bytes(18), 'hex'); d devices;
begin
  if not is_admin_of(p_company) then raise exception 'Accès refusé'; end if;
  insert into devices (company_id, type, label, vehicle_id, stop_id, client_id, serial, token_hash)
  values (p_company, p_type, p_label, p_vehicle, p_stop, p_client, p_serial, encode(digest(tok, 'sha256'), 'hex'))
  returning * into d;
  return jsonb_build_object('id', d.id, 'token', tok);
end $$;

create or replace function rotate_device_token(p_device uuid) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare tok text := encode(gen_random_bytes(18), 'hex');
begin
  if not is_admin_of((select company_id from devices where id = p_device)) then raise exception 'Accès refusé'; end if;
  update devices set token_hash = encode(digest(tok, 'sha256'), 'hex') where id = p_device;
  return tok;
end $$;

-- Authentifie un appareil par son jeton (usage interne)
create or replace function device_auth(p_token text) returns devices
language plpgsql security definer set search_path = public, extensions as $$
declare d devices;
begin
  select * into d from devices where token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex') and status = 'active';
  if d.id is null then raise exception 'Appareil inconnu ou désactivé'; end if;
  update devices set last_seen_at = now() where id = d.id;
  return d;
end $$;

-- Battement de cœur : l'appareil se signale et reçoit son contexte
create or replace function device_hello(p_token text, p_version text default null) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare d devices; c clients; s stops; v vehicles; co companies;
begin
  d := device_auth(p_token);
  update devices set app_version = coalesce(p_version, app_version) where id = d.id;
  select * into co from companies where id = d.company_id;
  select * into c from clients where id = d.client_id;
  select * into s from stops where id = d.stop_id;
  select * into v from vehicles where id = d.vehicle_id;
  return jsonb_build_object('device', jsonb_build_object('id', d.id, 'type', d.type, 'label', d.label, 'settings', d.settings),
    'company', jsonb_build_object('id', co.id, 'name', co.name),
    'venue', case when c.id is null then null else jsonb_build_object('id', c.id, 'name', c.name, 'lat', c.lat, 'lng', c.lng) end,
    'stop', case when s.id is null then null else jsonb_build_object('id', s.id, 'name', s.name, 'code', s.code, 'city_id', s.city_id) end,
    'vehicle', case when v.id is null then null else jsonb_build_object('id', v.id, 'fleet_number', v.fleet_number, 'mode', v.mode) end);
end $$;

-- ---------------------------------------------------------------------
-- Courses : origine (app, borne, téléphone), partenaire, itinéraire routier
-- ---------------------------------------------------------------------
alter table ride_requests add column source text not null default 'app' check (source in ('app', 'kiosk', 'phone', 'dispatch'));
alter table ride_requests add column client_id uuid references clients(id);
alter table ride_requests add column device_id uuid references devices(id);
alter table ride_requests add column guest_name text;
alter table ride_requests add column guest_phone text;
alter table ride_requests add column passengers int not null default 1;
alter table ride_requests add column eta_min int;
alter table ride_requests add column route_minutes int;
alter table ride_requests add column paid_on_account boolean not null default false;
alter table ride_requests alter column passenger_id drop not null;
alter table ride_requests add constraint ride_has_customer check (passenger_id is not null or client_id is not null);

-- Prix du taxi avec la distance routière si l'app l'a obtenue d'un service
-- d'itinéraire (OSRM / OpenRouteService). Bornée par la distance à vol d'oiseau
-- pour qu'un client ne puisse pas fixer un prix arbitraire.
create or replace function route_km(lat1 double precision, lng1 double precision, lat2 double precision,
                                    lng2 double precision, p_route_km numeric) returns numeric
language sql immutable set search_path = public, extensions as $$
  select case
    when p_route_km is null then km_between(lat1, lng1, lat2, lng2)
    else least(greatest(p_route_km, km_between(lat1, lng1, lat2, lng2) / 1.3), km_between(lat1, lng1, lat2, lng2) / 1.3 * 3)
  end
$$;

drop function if exists request_ride(uuid, transport_mode, text, double precision, double precision, text, double precision, double precision);
create or replace function request_ride(p_city uuid, p_mode transport_mode,
    p_pickup_label text, p_pickup_lat double precision, p_pickup_lng double precision,
    p_dropoff_label text, p_dropoff_lat double precision, p_dropoff_lng double precision,
    p_route_km numeric default null, p_route_min numeric default null)
returns ride_requests
language plpgsql security definer set search_path = public, extensions as $$
declare r ride_requests; v_km numeric; v_min numeric;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  if p_mode not in ('taxi', 'scooter') then raise exception 'Mode non disponible à la demande'; end if;
  v_km := route_km(p_pickup_lat, p_pickup_lng, p_dropoff_lat, p_dropoff_lng, p_route_km);
  v_min := case when p_route_min is null then v_km * 2.5 else least(p_route_min, v_km * 6) end;
  insert into ride_requests (city_id, passenger_id, mode, pickup_label, pickup_lat, pickup_lng,
                             dropoff_label, dropoff_lat, dropoff_lng, distance_km, route_minutes, quoted_amount)
  values (p_city, auth.uid(), p_mode, p_pickup_label, p_pickup_lat, p_pickup_lng,
          p_dropoff_label, p_dropoff_lat, p_dropoff_lng, v_km, round(v_min),
          quote_fare(p_city, null, p_mode, v_km, v_min))
  returning * into r;
  return r;
end $$;
grant execute on function request_ride(uuid, transport_mode, text, double precision, double precision, text, double precision, double precision, numeric, numeric) to authenticated;

-- Le chauffeur qui accepte donne son temps d'approche
drop function if exists accept_ride(uuid, uuid);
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
    and city_id in (select city_id from company_cities where company_id = a.company_id)
  returning * into r;
  if r.id is null then raise exception 'Course déjà prise ou hors de votre zone'; end if;
  return r;
end $$;
grant execute on function accept_ride(uuid, uuid, int) to authenticated;

-- Borne partenaire : un bouton, un taxi
create or replace function kiosk_order_taxi(p_token text, p_passengers int default 1,
    p_dropoff_label text default null, p_dropoff_lat double precision default null, p_dropoff_lng double precision default null,
    p_guest_name text default null, p_guest_phone text default null, p_on_account boolean default false)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare d devices; c clients; r ride_requests; v_city uuid; v_km numeric;
begin
  d := device_auth(p_token);
  if d.type <> 'kiosk' then raise exception 'Cet appareil n’est pas une borne'; end if;
  select * into c from clients where id = d.client_id;
  if c.id is null or c.lat is null then raise exception 'Borne non rattachée à un partenaire localisé'; end if;
  v_city := coalesce(c.city_id, (select city_id from company_cities where company_id = d.company_id limit 1));
  v_km := case when p_dropoff_lat is null then 0 else km_between(c.lat, c.lng, p_dropoff_lat, p_dropoff_lng) end;
  insert into ride_requests (city_id, company_id, client_id, device_id, source, mode, pickup_label, pickup_lat, pickup_lng,
      dropoff_label, dropoff_lat, dropoff_lng, distance_km, quoted_amount, guest_name, guest_phone, passengers, paid_on_account)
  values (v_city, d.company_id, c.id, d.id, 'kiosk', 'taxi', c.name, c.lat, c.lng,
      coalesce(p_dropoff_label, 'À indiquer au chauffeur'), coalesce(p_dropoff_lat, c.lat), coalesce(p_dropoff_lng, c.lng),
      v_km, quote_fare(v_city, d.company_id, 'taxi', v_km, v_km * 2.5), p_guest_name, p_guest_phone,
      greatest(1, least(p_passengers, 8)), p_on_account and c.on_account)
  returning * into r;
  return jsonb_build_object('ride_id', r.id, 'quoted_amount', r.quoted_amount);
end $$;

-- Suivi sur l'écran de la borne : indicatif du taxi, véhicule, temps d'approche
create or replace function kiosk_status(p_token text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare d devices;
begin
  d := device_auth(p_token);
  return coalesce((select jsonb_agg(x order by x->>'requested_at' desc) from (
    select jsonb_build_object('id', r.id, 'status', r.status, 'guest_name', r.guest_name, 'dropoff', r.dropoff_label,
      'requested_at', r.requested_at, 'eta_min', r.eta_min, 'accepted_at', r.accepted_at,
      'quoted_amount', r.quoted_amount, 'call_sign', dr.call_sign, 'fleet_number', v.fleet_number, 'plate', v.plate, 'model', v.model) x
    from ride_requests r left join drivers dr on dr.id = r.driver_id left join vehicles v on v.id = r.vehicle_id
    where r.device_id = d.id and r.requested_at > now() - interval '3 hours'
    order by r.requested_at desc limit 6) q), '[]'::jsonb);
end $$;

create or replace function kiosk_cancel(p_token text, p_ride uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare d devices;
begin
  d := device_auth(p_token);
  update ride_requests set status = 'cancelled' where id = p_ride and device_id = d.id and status in ('requested', 'accepted');
end $$;

-- ---------------------------------------------------------------------
-- TPE Corail Pay et tickets papier (voyageurs sans compte)
-- ---------------------------------------------------------------------
alter table payments alter column passenger_id drop not null;
alter table payments add column channel payment_channel not null default 'app';
alter table payments add column device_id uuid references devices(id);
alter table payments add column assignment_id uuid references assignments(id);
alter table tickets alter column passenger_id drop not null;
alter table tickets add column code text unique;
alter table tickets add column channel payment_channel not null default 'app';
alter table validations alter column passenger_id drop not null;

-- Le chauffeur (ou le guichet) déclenche un encaissement sur le TPE de son véhicule
create or replace function create_terminal_payment(p_assignment uuid, p_purpose payment_purpose,
    p_amount numeric default null, p_ride uuid default null) returns payments
language plpgsql security definer set search_path = public, extensions as $$
declare a assignments; v vehicles; t devices; pay payments; v_city uuid; v_amount numeric; cur char(3);
begin
  select * into a from assignments where id = p_assignment and driver_id = auth.uid() and status = 'in_progress';
  if a.id is null then raise exception 'Service non démarré'; end if;
  select * into v from vehicles where id = a.vehicle_id;
  select * into t from devices where vehicle_id = v.id and type = 'tpe' and status = 'active' limit 1;
  if t.id is null then raise exception 'Aucun TPE actif dans ce véhicule'; end if;
  v_city := coalesce((select city_id from lines where id = a.line_id), v.city_id);
  select c.currency_code into cur from cities ci join countries c on c.id = ci.country_id where ci.id = v_city;
  if p_purpose = 'ticket' then
    v_amount := quote_fare(v_city, a.company_id, v.mode);
  elsif p_purpose = 'ride' then
    select quoted_amount into v_amount from ride_requests where id = p_ride and driver_id = auth.uid();
  else
    raise exception 'Motif non pris en charge sur TPE';
  end if;
  v_amount := coalesce(p_amount, v_amount);
  if v_amount is null or v_amount <= 0 then raise exception 'Montant introuvable'; end if;
  insert into payments (company_id, amount, currency, purpose, reference_id, metadata, channel, device_id, assignment_id)
  values (a.company_id, v_amount, cur, p_purpose, p_ride,
          jsonb_build_object('city_id', v_city, 'transfer_window_min',
            coalesce((fare_policy_for(v_city, a.company_id, v.mode)).transfer_window_min, 90), 'ride_id', p_ride),
          'tpe', t.id, a.id)
  returning * into pay;
  return pay;
end $$;

-- Le TPE récupère l'encaissement à présenter (montant affiché au client)
create or replace function tpe_pending(p_token text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare d devices;
begin
  d := device_auth(p_token);
  if d.type <> 'tpe' then raise exception 'Cet appareil n’est pas un TPE'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'amount', amount, 'currency', currency, 'purpose', purpose,
                    'created_at', created_at) order by created_at)
                   from payments where device_id = d.id and status = 'pending' and created_at > now() - interval '15 minutes'), '[]'::jsonb);
end $$;

-- Délivrance : les billets payés sans compte reçoivent un code imprimé
create or replace function confirm_payment(p_payment uuid, p_provider_ref text, p_success boolean)
returns payments
language plpgsql security definer set search_path = public, extensions as $$
declare v_pay payments; v_days int; v_ticket uuid;
begin
  select * into v_pay from payments where id = p_payment for update;
  if v_pay.id is null then raise exception 'Paiement inconnu'; end if;
  if v_pay.status <> 'pending' then return v_pay; end if;

  if not p_success then
    update payments set status = 'failed', provider_ref = p_provider_ref where id = p_payment returning * into v_pay;
    return v_pay;
  end if;

  update payments set status = 'succeeded', provider_ref = p_provider_ref, confirmed_at = now()
  where id = p_payment returning * into v_pay;

  if v_pay.purpose = 'ticket' then
    insert into tickets (passenger_id, city_id, company_id, amount, currency, transfer_window_min, payment_id, channel, code)
    values (v_pay.passenger_id, (v_pay.metadata ->> 'city_id')::uuid, v_pay.company_id, v_pay.amount, v_pay.currency,
            coalesce((v_pay.metadata ->> 'transfer_window_min')::int, 90), v_pay.id, v_pay.channel,
            case when v_pay.passenger_id is null then 'T' || upper(encode(gen_random_bytes(5), 'hex')) end)
    returning id into v_ticket;
    update payments set reference_id = v_ticket where id = v_pay.id returning * into v_pay;
  elsif v_pay.purpose = 'pass' then
    select duration_days into v_days from pass_products where id = v_pay.reference_id;
    insert into passenger_passes (passenger_id, product_id, ends_at, status, payment_id)
    values (v_pay.passenger_id, v_pay.reference_id, now() + make_interval(days => v_days), 'active', v_pay.id);
  elsif v_pay.purpose = 'ride' then
    update ride_requests set payment_id = v_pay.id where id = coalesce((v_pay.metadata ->> 'ride_id')::uuid, v_pay.reference_id);
  end if;

  insert into audit_log (action, entity, entity_id, detail)
  values ('payment_confirmed', 'payments', v_pay.id, jsonb_build_object('provider_ref', p_provider_ref, 'channel', v_pay.channel));
  return v_pay;
end $$;
revoke execute on function confirm_payment(uuid, text, boolean) from public, anon, authenticated;

-- Le ticket imprimé par le TPE, pour le lecteur de tickets
create or replace function payment_ticket(p_payment uuid) returns jsonb
language sql stable security definer set search_path = public, extensions as $$
  select jsonb_build_object('code', t.code, 'amount', t.amount, 'currency', t.currency, 'window_min', t.transfer_window_min)
  from tickets t join payments p on p.id = t.payment_id
  join assignments a on a.id = p.assignment_id
  where p.id = p_payment and (a.driver_id = auth.uid() or is_staff_of(p.company_id))
$$;

-- Validation : Go Pass (QR de l'app) ou code d'un ticket papier
create or replace function validate_go_pass(p_qr_token text, p_assignment uuid, p_stop uuid default null)
returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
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

  -- Ticket papier (code imprimé par un TPE ou un kiosque)
  select * into t from tickets where code = upper(p_qr_token) for update;
  if t.id is not null then
    if t.status = 'paid' then
      update tickets set status = 'active', first_validated_at = now(),
             window_ends_at = now() + make_interval(mins => transfer_window_min) where id = t.id returning * into t;
      insert into validations (ticket_id, assignment_id, vehicle_id, line_id, stop_id, mode, kind)
      values (t.id, a.id, v.id, l.id, p_stop, v.mode, 'first');
    elsif t.status = 'active' and t.window_ends_at > now() then
      insert into validations (ticket_id, assignment_id, vehicle_id, line_id, stop_id, mode, kind)
      values (t.id, a.id, v.id, l.id, p_stop, v.mode, 'transfer');
    else
      return jsonb_build_object('ok', false, 'message', 'Ticket expiré');
    end if;
    update assignments set passengers = passengers + 1 where id = a.id;
    return jsonb_build_object('ok', true, 'kind', case when t.first_validated_at > now() - interval '2 seconds' then 'first' else 'transfer' end,
                              'message', 'Ticket valide', 'window_ends_at', t.window_ends_at);
  end if;

  select passenger_id into pax from go_passes where qr_token = p_qr_token and status = 'active';
  if pax is null then
    return jsonb_build_object('ok', false, 'message', 'Go Pass ou ticket inconnu');
  end if;

  select pp2.* into pp from passenger_passes pp2 join pass_products pr on pr.id = pp2.product_id
  where pp2.passenger_id = pax and pp2.status = 'active' and now() between pp2.starts_at and pp2.ends_at
    and pr.city_id = v_city and v.mode = any (pr.modes)
  order by pp2.ends_at desc limit 1;
  if pp.id is not null then
    insert into validations (passenger_id, pass_id, assignment_id, vehicle_id, line_id, stop_id, mode, kind)
    values (pax, pp.id, a.id, v.id, l.id, p_stop, v.mode, 'pass');
    update assignments set passengers = passengers + 1 where id = a.id;
    return jsonb_build_object('ok', true, 'kind', 'pass', 'message', 'Abonnement valide', 'valid_until', pp.ends_at);
  end if;

  select * into t from tickets
  where passenger_id = pax and city_id = v_city and status = 'active' and window_ends_at > now()
  order by window_ends_at desc limit 1;
  if t.id is not null then
    insert into validations (passenger_id, ticket_id, assignment_id, vehicle_id, line_id, stop_id, mode, kind)
    values (pax, t.id, a.id, v.id, l.id, p_stop, v.mode, 'transfer');
    update assignments set passengers = passengers + 1 where id = a.id;
    return jsonb_build_object('ok', true, 'kind', 'transfer', 'message', 'Correspondance incluse', 'window_ends_at', t.window_ends_at);
  end if;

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
    return jsonb_build_object('ok', true, 'kind', 'first', 'message', 'Billet validé', 'window_ends_at', t.window_ends_at);
  end if;

  return jsonb_build_object('ok', false, 'message', 'Aucun titre valide : achat requis');
end $$;

-- Valideur fixe ou lecteur de tickets (en station) : même règle, authentifié par jeton
create or replace function device_validate(p_token text, p_code text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare d devices; a assignments; drv uuid; res jsonb;
begin
  d := device_auth(p_token);
  if d.type not in ('validator', 'ticket_reader') then raise exception 'Appareil non valideur'; end if;
  select * into a from assignments where vehicle_id = d.vehicle_id and status = 'in_progress' order by started_at desc limit 1;
  if a.id is null then return jsonb_build_object('ok', false, 'message', 'Véhicule hors service'); end if;
  -- exécute la validation au nom du chauffeur en service sur ce véhicule
  perform set_config('request.jwt.claim.sub', a.driver_id::text, true);
  res := validate_go_pass(p_code, a.id, d.stop_id);
  return res;
end $$;

-- ---------------------------------------------------------------------
-- Positions en direct avec indicatif (salle de contrôle, cartes)
-- ---------------------------------------------------------------------
create view v_live_vehicles with (security_invoker = true) as
select v.id, v.company_id, v.city_id, v.mode, v.fleet_number, v.plate, v.status, v.battery_pct,
       v.last_lat, v.last_lng, v.last_seen_at,
       a.id as assignment_id, a.line_id, a.passengers, d.call_sign, p.full_name as driver_name,
       l.code as line_code, l.color as line_color,
       (select r.status from ride_requests r where r.vehicle_id = v.id and r.status in ('accepted', 'arrived', 'in_progress')
        order by r.accepted_at desc limit 1) as ride_status
from vehicles v
left join lateral (select * from assignments x where x.vehicle_id = v.id and x.status = 'in_progress' order by x.started_at desc limit 1) a on true
left join drivers d on d.id = a.driver_id
left join profiles p on p.id = a.driver_id
left join lines l on l.id = a.line_id;

-- ---------------------------------------------------------------------
-- Info trafic et écrans AVI (affichage voyageurs en station, type RATP)
-- ---------------------------------------------------------------------
create table disruptions (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references companies(id) on delete cascade,
  city_id     uuid references cities(id),
  line_id     uuid references lines(id) on delete cascade,
  stop_id     uuid references stops(id) on delete cascade,
  severity    text not null default 'info' check (severity in ('info', 'warning', 'blocking')),
  title       text not null,
  message     text,
  starts_at   timestamptz not null default now(),
  ends_at     timestamptz,
  created_at  timestamptz not null default now()
);

-- Prochains passages à un arrêt : véhicules en ligne (temps réel) sinon fréquence théorique
create or replace function next_departures(p_stop uuid) returns jsonb
language plpgsql stable security definer set search_path = public, extensions as $$
declare res jsonb;
begin
  with ls as (
    select l.id line_id, l.code, l.name, l.color, l.mode, l.headway_peak_min, l.headway_offpeak_min,
           l.first_departure, l.last_departure, s.seq, s.minutes,
           (select st.name from line_stops x join stops st on st.id = x.stop_id where x.line_id = l.id order by x.seq desc limit 1) as terminus_end,
           (select st.name from line_stops x join stops st on st.id = x.stop_id where x.line_id = l.id order by x.seq limit 1) as terminus_start
    from line_stops s join lines l on l.id = s.line_id
    where s.stop_id = p_stop and l.status = 'active'
  ), live as (
    select ls.line_id, v.fleet_number,
           (select x.minutes from line_stops x join stops st on st.id = x.stop_id where x.line_id = ls.line_id
            order by (st.lat - v.last_lat)^2 + (st.lng - v.last_lng)^2 limit 1) as veh_minutes
    from ls join assignments a on a.line_id = ls.line_id and a.status = 'in_progress'
    join vehicles v on v.id = a.vehicle_id where v.last_lat is not null and v.last_seen_at > now() - interval '15 minutes'
  )
  select jsonb_agg(jsonb_build_object(
      'line_id', ls.line_id, 'code', ls.code, 'name', ls.name, 'color', ls.color, 'mode', ls.mode,
      'directions', jsonb_build_array(ls.terminus_end, ls.terminus_start),
      'live', coalesce((select jsonb_agg(abs(ls.minutes - lv.veh_minutes) order by abs(ls.minutes - lv.veh_minutes))
                        from live lv where lv.line_id = ls.line_id), '[]'::jsonb),
      'headway_min', case when extract(hour from now() at time zone 'Africa/Brazzaville') between 6 and 9
                            or extract(hour from now() at time zone 'Africa/Brazzaville') between 16 and 19
                          then ls.headway_peak_min else ls.headway_offpeak_min end,
      'in_service', (now() at time zone 'Africa/Brazzaville')::time between ls.first_departure and ls.last_departure,
      'stops', (select jsonb_agg(jsonb_build_object('name', st.name, 'here', x.stop_id = p_stop) order by x.seq)
                from line_stops x join stops st on st.id = x.stop_id where x.line_id = ls.line_id)
    ) order by ls.code) into res from ls;
  return coalesce(res, '[]'::jsonb);
end $$;

-- Tableau d'un écran AVI : public (aucune donnée personnelle)
create or replace function avi_board(p_stop uuid) returns jsonb
language sql stable security definer set search_path = public, extensions as $$
  select jsonb_build_object(
    'stop', (select jsonb_build_object('id', s.id, 'name', s.name, 'code', s.code, 'city', c.name)
             from stops s join cities c on c.id = s.city_id where s.id = p_stop),
    'departures', next_departures(p_stop),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('severity', d.severity, 'title', d.title, 'message', d.message,
                         'line', (select code from lines where id = d.line_id)) order by d.severity desc, d.starts_at desc)
                 from disruptions d
                 where (d.stop_id = p_stop or d.line_id in (select line_id from line_stops where stop_id = p_stop)
                        or (d.stop_id is null and d.line_id is null and d.city_id = (select city_id from stops where id = p_stop)))
                   and d.starts_at <= now() and (d.ends_at is null or d.ends_at > now())), '[]'::jsonb),
    'now', now())
$$;
grant execute on function avi_board(uuid) to anon, authenticated;

-- ---------------------------------------------------------------------
-- Régie publicitaire : tablettes embarquées
-- ---------------------------------------------------------------------
create table ad_campaigns (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references companies(id) on delete cascade,
  advertiser_id uuid references clients(id),
  title         text not null,
  media_url     text not null,
  media_type    text not null default 'image' check (media_type in ('image', 'video')),
  duration_s    int not null default 10 check (duration_s between 3 and 120),
  starts_at     date not null default current_date,
  ends_at       date,
  target_modes  transport_mode[] not null default '{bus,taxi}',
  target_lines  uuid[] not null default '{}',
  zone_lat      double precision,
  zone_lng      double precision,
  zone_radius_km numeric,
  priority      int not null default 1,
  cpm           numeric(12,2) not null default 0,      -- prix pour 1 000 diffusions
  status        record_status not null default 'active',
  created_at    timestamptz not null default now()
);

create table ad_impressions (
  id           bigint generated always as identity primary key,
  campaign_id  uuid not null references ad_campaigns(id) on delete cascade,
  device_id    uuid references devices(id) on delete set null,
  vehicle_id   uuid references vehicles(id) on delete set null,
  lat          double precision,
  lng          double precision,
  at           timestamptz not null default now()
);
create index on ad_impressions (campaign_id, at);

-- Programme d'une tablette : campagnes actives qui ciblent son véhicule et sa position
create or replace function tablet_playlist(p_token text, p_lat double precision default null, p_lng double precision default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare d devices; v vehicles; a assignments; nxt jsonb;
begin
  d := device_auth(p_token);
  if d.type <> 'tablet' then raise exception 'Cet appareil n’est pas une tablette'; end if;
  select * into v from vehicles where id = d.vehicle_id;
  select * into a from assignments where vehicle_id = v.id and status = 'in_progress' order by started_at desc limit 1;
  return jsonb_build_object(
    'vehicle', jsonb_build_object('fleet_number', v.fleet_number, 'mode', v.mode),
    'line', (select jsonb_build_object('code', code, 'name', name, 'color', color) from lines where id = a.line_id),
    'ads', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'media_url', c.media_url,
                     'media_type', c.media_type, 'duration_s', c.duration_s) order by c.priority desc, c.created_at)
              from ad_campaigns c
              where c.company_id = d.company_id and c.status = 'active'
                and c.starts_at <= current_date and (c.ends_at is null or c.ends_at >= current_date)
                and (v.mode = any (c.target_modes))
                and (cardinality(c.target_lines) = 0 or a.line_id = any (c.target_lines))
                and (c.zone_lat is null or p_lat is null
                     or km_between(c.zone_lat, c.zone_lng, p_lat, p_lng) / 1.3 <= c.zone_radius_km)), '[]'::jsonb));
end $$;

create or replace function tablet_log(p_token text, p_campaigns uuid[], p_lat double precision default null,
                                      p_lng double precision default null) returns int
language plpgsql security definer set search_path = public, extensions as $$
declare d devices; n int;
begin
  d := device_auth(p_token);
  insert into ad_impressions (campaign_id, device_id, vehicle_id, lat, lng)
  select c, d.id, d.vehicle_id, p_lat, p_lng from unnest(p_campaigns) c
  where exists (select 1 from ad_campaigns x where x.id = c and x.company_id = d.company_id);
  get diagnostics n = row_count;
  return n;
end $$;

create view v_ad_stats with (security_invoker = true) as
select c.*, cl.name as advertiser_name,
       (select count(*) from ad_impressions i where i.campaign_id = c.id) as impressions,
       (select count(*) from ad_impressions i where i.campaign_id = c.id and i.at > now() - interval '1 day') as impressions_24h,
       round((select count(*) from ad_impressions i where i.campaign_id = c.id) * c.cpm / 1000, 0) as revenue
from ad_campaigns c left join clients cl on cl.id = c.advertiser_id;

-- ---------------------------------------------------------------------
-- Facturation et comptabilité (plan SYSCOHADA simplifié)
-- ---------------------------------------------------------------------
alter table countries add column vat_rate numeric(5,2) not null default 0;
update countries set vat_rate = 18.90 where iso_code = 'CG';   -- HYPOTHÈSE : TVA 18 % + centimes additionnels, à valider (transport public possiblement exonéré)

create table invoices (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references companies(id) on delete cascade,
  client_id    uuid not null references clients(id),
  number       text not null,
  period_start date,
  period_end   date,
  issued_on    date not null default current_date,
  due_on       date not null default current_date + 30,
  currency     char(3) not null default 'XAF',
  total_ht     numeric(14,2) not null default 0,
  vat_rate     numeric(5,2) not null default 0,
  total_vat    numeric(14,2) not null default 0,
  total_ttc    numeric(14,2) not null default 0,
  status       invoice_status not null default 'draft',
  notes        text,
  unique (company_id, number)
);

create table invoice_lines (
  id          uuid primary key default gen_random_uuid(),
  invoice_id  uuid not null references invoices(id) on delete cascade,
  label       text not null,
  quantity    numeric(12,2) not null default 1,
  unit_price  numeric(14,2) not null,
  amount      numeric(14,2) generated always as (quantity * unit_price) stored,
  ride_id     uuid references ride_requests(id),
  campaign_id uuid references ad_campaigns(id)
);

create or replace function recompute_invoice(p_invoice uuid) returns invoices
language plpgsql security definer set search_path = public, extensions as $$
declare i invoices;
begin
  update invoices set total_ht = coalesce((select sum(amount) from invoice_lines where invoice_id = p_invoice), 0)
  where id = p_invoice returning * into i;
  update invoices set total_vat = round(i.total_ht * i.vat_rate / 100), total_ttc = i.total_ht + round(i.total_ht * i.vat_rate / 100)
  where id = p_invoice returning * into i;
  return i;
end $$;

-- Factures du mois : courses en compte des partenaires et diffusions des annonceurs
create or replace function generate_invoices(p_company uuid, p_month date default date_trunc('month', current_date - 1)::date)
returns int language plpgsql security definer set search_path = public, extensions as $$
declare c clients; inv invoices; n int := 0; v_end date := (p_month + interval '1 month - 1 day')::date;
  v_vat numeric; v_cur char(3); seq int;
begin
  if not is_admin_of(p_company) then raise exception 'Accès refusé'; end if;
  select co.vat_rate, co.currency_code into v_vat, v_cur from companies cp join countries co on co.id = cp.country_id where cp.id = p_company;
  for c in select * from clients where company_id = p_company and status = 'active' loop
    if exists (select 1 from invoices where client_id = c.id and period_start = p_month and status <> 'cancelled') then continue; end if;
    if not exists (select 1 from ride_requests r where r.client_id = c.id and r.paid_on_account and r.status = 'completed'
                     and r.completed_at::date between p_month and v_end)
       and not exists (select 1 from ad_campaigns a join ad_impressions i on i.campaign_id = a.id
                       where a.advertiser_id = c.id and i.at::date between p_month and v_end) then
      continue;
    end if;
    select count(*) + 1 into seq from invoices where company_id = p_company and issued_on >= date_trunc('year', current_date);
    insert into invoices (company_id, client_id, number, period_start, period_end, currency, vat_rate)
    values (p_company, c.id, 'F' || to_char(current_date, 'YYYY') || '-' || lpad(seq::text, 4, '0'), p_month, v_end, v_cur, v_vat)
    returning * into inv;
    insert into invoice_lines (invoice_id, label, unit_price, ride_id)
    select inv.id, 'Course ' || to_char(r.completed_at, 'DD/MM HH24:MI') || ' · ' || r.pickup_label || ' → ' || r.dropoff_label
           || coalesce(' (' || r.guest_name || ')', ''), round(r.quoted_amount / (1 + v_vat / 100)), r.id
    from ride_requests r where r.client_id = c.id and r.paid_on_account and r.status = 'completed'
      and r.completed_at::date between p_month and v_end;
    insert into invoice_lines (invoice_id, label, quantity, unit_price, campaign_id)
    select inv.id, 'Diffusions « ' || a.title || ' » (pour 1 000)', round(count(*) / 1000.0, 2), a.cpm, a.id
    from ad_campaigns a join ad_impressions i on i.campaign_id = a.id
    where a.advertiser_id = c.id and i.at::date between p_month and v_end group by a.id, a.title, a.cpm;
    perform recompute_invoice(inv.id);
    n := n + 1;
  end loop;
  return n;
end $$;

create table ledger_accounts (
  code   text primary key,
  label  text not null
);
insert into ledger_accounts values
  ('411', 'Clients'), ('4431', 'TVA facturée sur ventes'), ('521', 'Banque / compte Corail Pay'),
  ('571', 'Caisse'), ('631', 'Frais bancaires et commissions Corail Pay'), ('6324', 'Commissions partenaires'),
  ('7061', 'Ventes de titres de transport'), ('7062', 'Courses taxi'), ('7063', 'Abonnements'), ('7071', 'Recettes publicitaires');

create table journal_entries (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references companies(id) on delete cascade,
  entry_date  date not null default current_date,
  journal     text not null check (journal in ('VT', 'BQ', 'OD')),
  reference   text,
  label       text not null,
  payment_id  uuid unique references payments(id),
  invoice_id  uuid unique references invoices(id),
  created_at  timestamptz not null default now()
);
create table journal_lines (
  id        bigint generated always as identity primary key,
  entry_id  uuid not null references journal_entries(id) on delete cascade,
  account   text not null references ledger_accounts(code),
  debit     numeric(14,2) not null default 0,
  credit    numeric(14,2) not null default 0
);

-- Chaque encaissement réussi est passé en comptabilité automatiquement
create or replace function post_payment() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare e uuid; v_vat numeric; ht numeric; tva numeric; fee numeric; acc text;
begin
  if new.status <> 'succeeded' or old.status = 'succeeded' or new.company_id is null then return new; end if;
  select co.vat_rate into v_vat from companies c join countries co on co.id = c.country_id where c.id = new.company_id;
  ht := round(new.amount / (1 + coalesce(v_vat, 0) / 100)); tva := new.amount - ht;
  fee := round(new.amount * coalesce((select fee_percent from corail_pay_accounts where company_id = new.company_id), 0) / 100);
  acc := case new.purpose when 'ticket' then '7061' when 'ride' then '7062' when 'pass' then '7063' else '7061' end;
  insert into journal_entries (company_id, entry_date, journal, reference, label, payment_id)
  values (new.company_id, coalesce(new.confirmed_at, now())::date, 'BQ', new.provider_ref,
          'Encaissement Corail Pay · ' || new.purpose || ' · ' || new.channel, new.id) returning id into e;
  insert into journal_lines (entry_id, account, debit, credit) values
    (e, '521', new.amount - fee, 0), (e, '631', fee, 0), (e, acc, 0, ht), (e, '4431', 0, tva);
  return new;
end $$;
create trigger payments_post after update of status on payments for each row execute function post_payment();

create view v_journal with (security_invoker = true) as
select e.company_id, e.entry_date, e.journal, e.reference, e.label, l.account, a.label as account_label, l.debit, l.credit, e.id as entry_id
from journal_entries e join journal_lines l on l.entry_id = e.id join ledger_accounts a on a.code = l.account;

create view v_invoices with (security_invoker = true) as
select i.*, c.name as client_name, c.email as client_email,
       (select count(*) from invoice_lines l where l.invoice_id = i.id) as lines_count
from invoices i join clients c on c.id = i.client_id;

-- ---------------------------------------------------------------------
-- Marketing (Mailchimp)
-- ---------------------------------------------------------------------
alter table profiles add column marketing_opt_in boolean not null default false;
create table marketing_settings (
  company_id       uuid primary key references companies(id) on delete cascade,
  mailchimp_server text,          -- ex. us21 (préfixe de l'API) ; la clé est un secret serveur
  audience_id      text,
  last_sync_at     timestamptz,
  last_sync_count  int
);
-- Audience d'une compagnie : voyageurs consentants ayant voyagé sur son réseau
create or replace function marketing_audience(p_company uuid) returns table (email text, full_name text, city text, trips bigint, last_trip timestamptz)
language sql stable security definer set search_path = public, extensions as $$
  select p.email, p.full_name, ci.name, count(va.id), max(va.validated_at)
  from profiles p
  left join cities ci on ci.id = p.city_id
  left join validations va on va.passenger_id = p.id
       and va.assignment_id in (select id from assignments where company_id = p_company)
  where is_staff_of(p_company) and p.role = 'passenger' and p.marketing_opt_in and p.email is not null
    and (exists (select 1 from validations x join assignments a on a.id = x.assignment_id where x.passenger_id = p.id and a.company_id = p_company)
         or exists (select 1 from ride_requests r where r.passenger_id = p.id and r.company_id = p_company)
         or p.city_id in (select city_id from company_cities where company_id = p_company))
  group by p.email, p.full_name, ci.name
$$;


-- Les vues « x.* » figent leurs colonnes : on les recrée pour exposer les nouvelles
drop view if exists v_rides;
create view v_rides with (security_invoker = true) as
select r.*, coalesce(p.full_name, r.guest_name) as passenger_name, coalesce(p.phone, r.guest_phone) as passenger_phone,
       v.fleet_number, v.plate, d.call_sign, cl.name as client_name
from ride_requests r left join profiles p on p.id = r.passenger_id
left join vehicles v on v.id = r.vehicle_id left join drivers d on d.id = r.driver_id
left join clients cl on cl.id = r.client_id;

drop view if exists v_payments;
create view v_payments with (security_invoker = true) as
select pa.*, p.full_name as passenger_name, c.name as company_name, dv.label as device_label
from payments pa left join profiles p on p.id = pa.passenger_id left join companies c on c.id = pa.company_id
left join devices dv on dv.id = pa.device_id;

drop view if exists v_drivers;
create view v_drivers with (security_invoker = true) as
select d.*, p.full_name, p.phone, p.email from drivers d join profiles p on p.id = d.id;

drop view if exists v_companies;
create view v_companies with (security_invoker = true) as
select c.*, co.name as country_name, co.currency_code,
       (select count(*) from company_cities cc where cc.company_id = c.id) as cities_count
from companies c join countries co on co.id = c.country_id;

drop view if exists v_profiles;
create view v_profiles with (security_invoker = true) as
select p.*, c.name as company_name from profiles p left join companies c on c.id = p.company_id;

drop view if exists v_assignments;
create view v_assignments with (security_invoker = true) as
select a.*, p.full_name as driver_name, d.call_sign, v.fleet_number, v.mode as vehicle_mode, v.capacity,
       l.code as line_code, l.name as line_name, l.color as line_color, v.city_id,
       (select t.id from devices t where t.vehicle_id = v.id and t.type = 'tpe' and t.status = 'active' limit 1) as tpe_id
from assignments a join profiles p on p.id = a.driver_id join drivers d on d.id = a.driver_id
join vehicles v on v.id = a.vehicle_id left join lines l on l.id = a.line_id;

create view v_devices with (security_invoker = true) as
select dv.id, dv.company_id, dv.type, dv.label, dv.serial, dv.vehicle_id, dv.stop_id, dv.client_id, dv.status,
       dv.last_seen_at, dv.app_version, dv.settings, dv.created_at,
       v.fleet_number, s.name as stop_name, c.name as client_name,
       (dv.last_seen_at > now() - interval '5 minutes') as online
from devices dv left join vehicles v on v.id = dv.vehicle_id left join stops s on s.id = dv.stop_id
left join clients c on c.id = dv.client_id;

-- ---------------------------------------------------------------------
-- Sécurité des nouvelles tables
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['clients','devices','disruptions','ad_campaigns','ad_impressions','invoices','invoice_lines',
                           'ledger_accounts','journal_entries','journal_lines','marketing_settings']
  loop execute format('alter table %I enable row level security', t); end loop;
end $$;

create policy clients_staff on clients for all using (is_staff_of(company_id)) with check (is_staff_of(company_id));
create policy devices_staff on devices for select using (is_staff_of(company_id));
create policy devices_admin on devices for update using (is_admin_of(company_id)) with check (is_admin_of(company_id));
create policy devices_delete on devices for delete using (is_admin_of(company_id));
create policy disruptions_read on disruptions for select using (true);
create policy disruptions_staff on disruptions for all using (is_staff_of(company_id)) with check (is_staff_of(company_id));
create policy ads_staff on ad_campaigns for all using (is_staff_of(company_id)) with check (is_staff_of(company_id));
create policy adi_staff on ad_impressions for select using (is_staff_of((select company_id from ad_campaigns where id = campaign_id)));
create policy inv_staff on invoices for all using (is_admin_of(company_id)) with check (is_admin_of(company_id));
create policy invl_staff on invoice_lines for all
  using (is_admin_of((select company_id from invoices where id = invoice_id)))
  with check (is_admin_of((select company_id from invoices where id = invoice_id)));
create policy accounts_read on ledger_accounts for select using (true);
create policy je_staff on journal_entries for select using (is_admin_of(company_id));
create policy jl_staff on journal_lines for select using (is_admin_of((select company_id from journal_entries where id = entry_id)));
create policy mkt_staff on marketing_settings for all using (is_admin_of(company_id)) with check (is_admin_of(company_id));
-- Un partenaire voit ses courses (via la console) ; le chauffeur voit les courses de borne qui lui sont proposées
create policy rides_kiosk_driver on ride_requests for select
  using (status = 'requested' and source = 'kiosk' and exists (
    select 1 from drivers d where d.id = auth.uid() and d.company_id = ride_requests.company_id and ride_requests.mode = any (d.modes)));

-- Droits d'exécution
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prosecdef
  loop execute format('revoke execute on function %s from public, anon', f.sig); end loop;
end $$;
revoke execute on function assign_call_sign() from authenticated;
revoke execute on function post_payment() from authenticated;
revoke execute on function device_auth(text) from authenticated;
revoke execute on function confirm_payment(uuid, text, boolean) from authenticated;
-- Fonctions des appareils : appelées sans compte, protégées par le jeton
grant execute on function device_hello(text, text), kiosk_order_taxi(text, int, text, double precision, double precision, text, text, boolean),
  kiosk_status(text), kiosk_cancel(text, uuid), tpe_pending(text), device_validate(text, text),
  tablet_playlist(text, double precision, double precision), tablet_log(text, uuid[], double precision, double precision),
  avi_board(uuid)
to anon, authenticated;
-- Fonctions utilisées par les règles d'accès : nécessaires aussi aux visiteurs non connectés
-- (elles ne renvoient que « vrai/faux » sur l'appelant lui-même)
grant execute on function my_company(), is_super_admin(), is_staff_of(uuid), is_admin_of(uuid), operates_city(uuid) to anon;
grant execute on function create_device(uuid, device_type, text, uuid, uuid, uuid, text), rotate_device_token(uuid),
  create_terminal_payment(uuid, payment_purpose, numeric, uuid), payment_ticket(uuid), next_departures(uuid),
  generate_invoices(uuid, date), recompute_invoice(uuid), marketing_audience(uuid)
to authenticated;

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table payments, devices, disruptions;
  end if;
end $$;
