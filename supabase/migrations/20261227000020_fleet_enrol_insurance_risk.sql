-- =====================================================================
-- Propriétaires de flotte, enrôlement des chauffeurs, assurances et
-- accidents (alertes), profil de risque et notation des chauffeurs
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Propriétaires de flotte
-- Un propriétaire met ses véhicules à la disposition d'une compagnie de la
-- plateforme. La compagnie valide chaque véhicule et fixe la part du
-- propriétaire (en % du montant encaissé avec le véhicule, prélevée sur la
-- part de la compagnie : la rémunération du chauffeur ne change pas).
-- ---------------------------------------------------------------------
create table if not exists fleet_owners (
  id                 uuid primary key references profiles(id) on delete cascade,
  business_name      text not null,
  phone              text,
  city_id            uuid references cities(id),
  corail_pay_account text,
  status             text not null default 'active' check (status in ('active', 'suspended')),
  created_at         timestamptz not null default now()
);
alter table fleet_owners enable row level security;

alter table vehicles add column if not exists owner_id uuid references fleet_owners(id) on delete set null;
alter table vehicles add column if not exists owner_share_pct numeric(5,2) not null default 0 check (owner_share_pct between 0 and 80);
alter table vehicles add column if not exists approval text not null default 'approved' check (approval in ('pending', 'approved', 'rejected'));
alter table vehicles add column if not exists rejection_reason text;
alter table vehicles add column if not exists year int;
alter table vehicles add column if not exists color text;
alter table vehicles add column if not exists inspection_expiry date;
alter table vehicles add column if not exists registration_doc text;
alter table vehicles add column if not exists photo_url text;
alter table vehicles add column if not exists submitted_at timestamptz;
create index if not exists vehicles_owner on vehicles (owner_id);

create policy fleet_owner_self on fleet_owners for select using (id = auth.uid() or is_super_admin()
  or exists (select 1 from vehicles v where v.owner_id = fleet_owners.id and is_staff_of(v.company_id)));
create policy fleet_owner_update on fleet_owners for update using (id = auth.uid()) with check (id = auth.uid() and status = 'active');
grant select, update on fleet_owners to authenticated;
create policy vehicles_owner on vehicles for select using (owner_id = auth.uid());

-- Compagnies présentes dans une ville (pour qu'un propriétaire ou un candidat chauffeur choisisse son exploitant)
create or replace function list_operators(p_city uuid) returns table (id uuid, name text, modes text[])
language sql stable security definer set search_path = public as $$
  select c.id, c.name, array(select distinct v.mode::text from vehicles v where v.company_id = c.id and v.city_id = p_city)
  from companies c join company_cities cc on cc.company_id = c.id
  where cc.city_id = p_city and c.status = 'active' order by c.name
$$;

create or replace function become_fleet_owner(p_name text, p_phone text, p_city uuid, p_account text default null)
returns fleet_owners language plpgsql security definer set search_path = public as $$
declare o fleet_owners;
begin
  if auth.uid() is null then raise exception 'Connexion requise'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'Nom ou raison sociale requis'; end if;
  insert into fleet_owners (id, business_name, phone, city_id, corail_pay_account)
  values (auth.uid(), trim(p_name), p_phone, p_city, nullif(trim(coalesce(p_account, '')), ''))
  on conflict (id) do update set business_name = excluded.business_name, phone = excluded.phone, city_id = excluded.city_id,
     corail_pay_account = coalesce(excluded.corail_pay_account, fleet_owners.corail_pay_account)
  returning * into o;
  return o;
end $$;

-- Le propriétaire propose un véhicule à une compagnie : il reste hors service tant qu'elle ne l'a pas validé
create or replace function submit_my_vehicle(p_company uuid, p_city uuid, p_mode transport_mode, p_plate text, p_model text,
    p_year int default null, p_color text default null, p_energy energy_type default 'petrol', p_capacity int default 4,
    p_inspection date default null, p_registration_doc text default null, p_photo text default null)
returns vehicles language plpgsql security definer set search_path = public as $$
declare v vehicles; n int;
begin
  if not exists (select 1 from fleet_owners where id = auth.uid() and status = 'active') then raise exception 'Créez d’abord votre espace propriétaire'; end if;
  if not exists (select 1 from company_cities where company_id = p_company and city_id = p_city) then raise exception 'Cette compagnie n’exploite pas cette ville'; end if;
  if coalesce(trim(p_plate), '') = '' then raise exception 'Immatriculation requise'; end if;
  if exists (select 1 from vehicles where upper(replace(plate, ' ', '')) = upper(replace(p_plate, ' ', ''))) then raise exception 'Ce véhicule est déjà enregistré'; end if;
  select count(*) + 1 into n from vehicles where company_id = p_company and owner_id is not null;
  insert into vehicles (company_id, city_id, mode, fleet_number, plate, model, year, color, energy, capacity, status, owner_id,
                        approval, inspection_expiry, registration_doc, photo_url, submitted_at)
  values (p_company, p_city, p_mode, 'P-' || lpad(n::text, 3, '0') || '-' || upper(left(regexp_replace(p_plate, '[^A-Za-z0-9]', '', 'g'), 6)),
          upper(trim(p_plate)), p_model, p_year, p_color, p_energy, greatest(1, coalesce(p_capacity, 4)), 'out_of_service', auth.uid(),
          'pending', p_inspection, p_registration_doc, p_photo, now())
  returning * into v;
  return v;
end $$;

-- Le propriétaire met à jour les pièces de son véhicule (contrôle technique, carte grise, photo)
create or replace function update_my_vehicle(p_vehicle uuid, p_inspection date, p_registration_doc text default null, p_photo text default null, p_color text default null)
returns vehicles language plpgsql security definer set search_path = public as $$
declare v vehicles;
begin
  update vehicles set inspection_expiry = coalesce(p_inspection, inspection_expiry), registration_doc = coalesce(p_registration_doc, registration_doc),
         photo_url = coalesce(p_photo, photo_url), color = coalesce(p_color, color)
  where id = p_vehicle and owner_id = auth.uid() returning * into v;
  if v.id is null then raise exception 'Véhicule introuvable'; end if;
  return v;
end $$;

-- La compagnie valide (avec la part du propriétaire) ou refuse le véhicule
create or replace function review_vehicle(p_vehicle uuid, p_ok boolean, p_share numeric default null, p_reason text default null)
returns vehicles language plpgsql security definer set search_path = public as $$
declare v vehicles;
begin
  select * into v from vehicles where id = p_vehicle;
  if v.id is null then raise exception 'Véhicule introuvable'; end if;
  if not is_admin_of(v.company_id) then raise exception 'Réservé aux administrateurs de la compagnie'; end if;
  update vehicles set approval = case when p_ok then 'approved' else 'rejected' end,
         status = (case when p_ok then 'available' else 'out_of_service' end)::vehicle_status,
         owner_share_pct = case when p_ok then coalesce(p_share, owner_share_pct) else owner_share_pct end,
         rejection_reason = case when p_ok then null else coalesce(p_reason, 'Refusé') end
  where id = p_vehicle returning * into v;
  if v.owner_id is not null then
    perform notify_user(v.owner_id, 'vehicle_review', 'RIDE : votre véhicule ' || coalesce(v.plate, v.fleet_number) ||
      case when p_ok then ' est validé et peut être mis en service.' else ' n’a pas été validé : ' || coalesce(p_reason, 'voir l’app') || '.' end);
  end if;
  return v;
end $$;

-- Un véhicule non validé ne peut pas être affecté à un service
create or replace function check_vehicle_approved() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select approval from vehicles where id = new.vehicle_id) <> 'approved' then
    raise exception 'Ce véhicule n’est pas encore validé par la compagnie';
  end if;
  return new;
end $$;
create or replace trigger assignment_vehicle_approved before insert or update of vehicle_id on assignments
  for each row execute function check_vehicle_approved();

-- Recettes par véhicule et par jour : courses (taxi, deux-roues) et billets validés à bord (bus, navette)
create or replace function vehicle_revenue(p_days int default 30, p_owner uuid default null, p_company uuid default null)
returns table (vehicle_id uuid, fleet_number text, plate text, mode text, company_id uuid, company_name text, owner_id uuid,
               owner_name text, owner_share_pct numeric, day date, rides int, ride_gross numeric, tickets int, ticket_gross numeric,
               gross numeric, owner_share numeric, currency text)
language plpgsql stable security definer set search_path = public as $$
begin
  if p_owner is not null and p_owner <> auth.uid() and not is_super_admin() then raise exception 'Accès refusé'; end if;
  if p_company is not null and not is_staff_of(p_company) then raise exception 'Accès refusé'; end if;
  if p_owner is null and p_company is null then raise exception 'Précisez le propriétaire ou la compagnie'; end if;
  return query
  with v as (
    select x.* from vehicles x where (p_owner is null or x.owner_id = p_owner) and (p_company is null or x.company_id = p_company)
  ), days as (
    select (now() at time zone 'Africa/Brazzaville')::date - g as d from generate_series(0, greatest(1, least(p_days, 366)) - 1) g
  ), r as (
    select rr.vehicle_id, (rr.completed_at at time zone 'Africa/Brazzaville')::date as d, count(*)::int as n, sum(rr.quoted_amount) as amt
    from ride_requests rr join v on v.id = rr.vehicle_id
    where rr.status = 'completed' and rr.completed_at >= now() - make_interval(days => greatest(1, least(p_days, 366)))
    group by 1, 2
  ), t as (
    select va.vehicle_id, (va.validated_at at time zone 'Africa/Brazzaville')::date as d, count(*)::int as n, sum(tk.amount) as amt
    from validations va join v on v.id = va.vehicle_id join tickets tk on tk.id = va.ticket_id
    where va.kind = 'first' and va.validated_at >= now() - make_interval(days => greatest(1, least(p_days, 366)))
    group by 1, 2
  )
  select v.id, v.fleet_number, v.plate, v.mode::text, v.company_id, c.name, v.owner_id, o.business_name, v.owner_share_pct, days.d,
         coalesce(r.n, 0), coalesce(r.amt, 0), coalesce(t.n, 0), coalesce(t.amt, 0),
         coalesce(r.amt, 0) + coalesce(t.amt, 0),
         money_round((coalesce(r.amt, 0) + coalesce(t.amt, 0)) * v.owner_share_pct / 100, coalesce(city_currency(v.city_id), company_currency(v.company_id))),
         coalesce(city_currency(v.city_id), company_currency(v.company_id))
  from v cross join days join companies c on c.id = v.company_id left join fleet_owners o on o.id = v.owner_id
  left join r on r.vehicle_id = v.id and r.d = days.d left join t on t.vehicle_id = v.id and t.d = days.d
  order by days.d desc, v.fleet_number;
end $$;

-- ---------------------------------------------------------------------
-- 2. Enrôlement des chauffeurs (comme sur Lyft) : candidature en ligne,
-- pièces justificatives, vérification et validation par la compagnie
-- ---------------------------------------------------------------------
create table if not exists driver_applications (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null references profiles(id) on delete cascade,
  company_id         uuid references companies(id) on delete cascade,
  city_id            uuid references cities(id),
  modes              transport_mode[] not null default '{taxi}',
  full_name          text,
  phone              text,
  birth_date         date,
  license_no         text,
  license_category   text,
  license_expiry     date,
  years_driving      int,
  vehicle_source     text not null default 'company' check (vehicle_source in ('own', 'fleet_owner', 'company')),
  vehicle_plate      text,
  vehicle_model      text,
  vehicle_year       int,
  insurer            text,
  insurance_policy   text,
  insurance_expiry   date,
  docs               jsonb not null default '{}',
  consent_background boolean not null default false,
  consent_terms      boolean not null default false,
  status             text not null default 'draft' check (status in ('draft', 'submitted', 'needs_info', 'approved', 'rejected')),
  review_note        text,
  reviewed_by        uuid references profiles(id),
  reviewed_at        timestamptz,
  submitted_at       timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (user_id)
);
alter table driver_applications enable row level security;
create policy app_self_read on driver_applications for select using (user_id = auth.uid() or is_staff_of(company_id));
create policy app_self_insert on driver_applications for insert with check (user_id = auth.uid() and status = 'draft');
create policy app_self_update on driver_applications for update
  using (user_id = auth.uid() and status in ('draft', 'needs_info'))
  with check (user_id = auth.uid() and status in ('draft', 'needs_info'));
grant select, insert, update on driver_applications to authenticated;

create or replace function touch_application() returns trigger language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end $$;
create or replace trigger application_touch before update on driver_applications for each row execute function touch_application();

-- Envoi du dossier : contrôle des champs et des pièces obligatoires
create or replace function submit_driver_application() returns driver_applications
language plpgsql security definer set search_path = public as $$
declare a driver_applications; missing text[] := '{}';
begin
  select * into a from driver_applications where user_id = auth.uid();
  if a.id is null then raise exception 'Aucune candidature'; end if;
  if a.status not in ('draft', 'needs_info') then raise exception 'Candidature déjà envoyée'; end if;
  if a.company_id is null then missing := array_append(missing, 'compagnie'::text); end if;
  if coalesce(a.full_name, '') = '' then missing := array_append(missing, 'nom'::text); end if;
  if coalesce(a.phone, '') = '' then missing := array_append(missing, 'téléphone'::text); end if;
  if a.birth_date is null or a.birth_date > current_date - interval '21 years' then missing := array_append(missing, 'âge (21 ans minimum)'::text); end if;
  if coalesce(a.license_no, '') = '' or a.license_expiry is null then missing := array_append(missing, 'permis'::text); end if;
  if a.license_expiry < current_date then missing := array_append(missing, 'permis expiré'::text); end if;
  if coalesce(a.docs->>'license_front', '') = '' then missing := array_append(missing, 'photo du permis'::text); end if;
  if coalesce(a.docs->>'id_card', '') = '' then missing := array_append(missing, 'pièce d’identité'::text); end if;
  if coalesce(a.docs->>'selfie', '') = '' then missing := array_append(missing, 'photo de profil'::text); end if;
  if a.vehicle_source = 'own' and (coalesce(a.vehicle_plate, '') = '' or coalesce(a.docs->>'registration', '') = '' or a.insurance_expiry is null) then
    missing := array_append(missing, 'véhicule (immatriculation, carte grise, assurance)'::text); end if;
  if not a.consent_background or not a.consent_terms then missing := array_append(missing, 'consentements'::text); end if;
  if cardinality(missing) > 0 then raise exception 'Dossier incomplet : %', array_to_string(missing, ', '); end if;
  update driver_applications set status = 'submitted', submitted_at = now(), review_note = null where id = a.id returning * into a;
  return a;
end $$;

-- Décision de la compagnie : validation (crée le chauffeur et, le cas échéant, son véhicule), complément demandé ou refus
create or replace function review_driver_application(p_app uuid, p_decision text, p_note text default null)
returns driver_applications language plpgsql security definer set search_path = public as $$
declare a driver_applications; v vehicles; n int;
begin
  select * into a from driver_applications where id = p_app;
  if a.id is null then raise exception 'Candidature introuvable'; end if;
  if not is_admin_of(a.company_id) then raise exception 'Réservé aux administrateurs de la compagnie'; end if;
  if a.status <> 'submitted' then raise exception 'Cette candidature n’est pas en attente de décision'; end if;
  if p_decision not in ('approved', 'needs_info', 'rejected') then raise exception 'Décision inconnue'; end if;
  if p_decision = 'approved' then
    if exists (select 1 from drivers where id = a.user_id) then raise exception 'Ce compte est déjà chauffeur'; end if;
    perform set_config('ride.role_change', 'on', true);
    update profiles set role = 'driver', company_id = a.company_id, full_name = coalesce(a.full_name, full_name),
           phone = coalesce(a.phone, phone), city_id = coalesce(a.city_id, city_id) where id = a.user_id;
    perform set_config('ride.role_change', 'off', true);
    insert into drivers (id, company_id, modes, license_no, license_expiry, status)
    values (a.user_id, a.company_id, a.modes, a.license_no, a.license_expiry, 'active');
    if a.vehicle_source = 'own' then
      insert into fleet_owners (id, business_name, phone, city_id) values (a.user_id, a.full_name, a.phone, a.city_id) on conflict (id) do nothing;
      select count(*) + 1 into n from vehicles where company_id = a.company_id and owner_id is not null;
      insert into vehicles (company_id, city_id, mode, fleet_number, plate, model, year, energy, capacity, status, owner_id, approval, registration_doc, submitted_at)
      values (a.company_id, a.city_id, a.modes[1], 'P-' || lpad(n::text, 3, '0') || '-' || upper(left(regexp_replace(a.vehicle_plate, '[^A-Za-z0-9]', '', 'g'), 6)),
              upper(a.vehicle_plate), a.vehicle_model, a.vehicle_year, 'petrol', 4, 'available', a.user_id, 'approved', a.docs->>'registration', now())
      returning * into v;
      if a.insurance_expiry is not null then
        insert into insurance_policies (company_id, vehicle_id, owner_id, insurer, policy_no, kind, starts_on, ends_on, document_url)
        values (a.company_id, v.id, a.user_id, coalesce(a.insurer, 'À préciser'), coalesce(a.insurance_policy, 'À préciser'), 'rc',
                current_date, a.insurance_expiry, a.docs->>'insurance');
      end if;
    end if;
  end if;
  update driver_applications set status = p_decision, review_note = p_note, reviewed_by = auth.uid(), reviewed_at = now()
  where id = p_app returning * into a;
  perform notify_user(a.user_id, 'driver_application', 'RIDE : ' || case p_decision
    when 'approved' then 'votre candidature chauffeur est validée. Ouvrez l’app chauffeur pour prendre votre premier service.'
    when 'needs_info' then 'il manque des éléments à votre candidature : ' || coalesce(p_note, 'voir l’app') || '.'
    else 'votre candidature chauffeur n’a pas été retenue.' end);
  return a;
end $$;

-- Le changement de rôle fait par la validation d'une candidature est autorisé
create or replace function protect_profile_role() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.role is distinct from old.role or new.company_id is distinct from old.company_id)
     and auth.uid() is not null
     and not is_super_admin()
     and coalesce(current_setting('ride.role_change', true), '') <> 'on'
     and not coalesce(is_admin_of(old.company_id) and new.company_id is not distinct from old.company_id and new.company_id is not null
              and new.role in ('dispatcher', 'driver') and old.role in ('dispatcher', 'driver'), false)
  then
    raise exception 'Changement de rôle ou de compagnie non autorisé';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- 3. Assurances, accidents et alertes
-- ---------------------------------------------------------------------
create table if not exists insurance_policies (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references companies(id) on delete cascade,
  vehicle_id   uuid references vehicles(id) on delete cascade,     -- vide = police de flotte (tous les véhicules de la compagnie)
  owner_id     uuid references fleet_owners(id) on delete set null,
  insurer      text not null,
  policy_no    text not null,
  kind         text not null default 'rc' check (kind in ('rc', 'tous_risques', 'passagers', 'flotte', 'autre')),
  starts_on    date,
  ends_on      date not null,
  premium      numeric(12,2),
  currency     char(3),
  document_url text,
  notes        text,
  created_at   timestamptz not null default now()
);
create index if not exists policies_vehicle on insurance_policies (vehicle_id, ends_on);
alter table insurance_policies enable row level security;
create policy policies_staff on insurance_policies for all using (is_staff_of(company_id)) with check (is_staff_of(company_id));
create policy policies_owner on insurance_policies for select using (owner_id = auth.uid()
  or exists (select 1 from vehicles v where v.id = vehicle_id and v.owner_id = auth.uid()));
grant select, insert, update, delete on insurance_policies to authenticated;

-- Le propriétaire déclare l'assurance de son véhicule
create or replace function add_my_policy(p_vehicle uuid, p_insurer text, p_policy text, p_kind text, p_starts date, p_ends date, p_doc text default null)
returns insurance_policies language plpgsql security definer set search_path = public as $$
declare v vehicles; p insurance_policies;
begin
  select * into v from vehicles where id = p_vehicle and owner_id = auth.uid();
  if v.id is null then raise exception 'Véhicule introuvable'; end if;
  if p_ends is null or coalesce(trim(p_insurer), '') = '' or coalesce(trim(p_policy), '') = '' then raise exception 'Assureur, n° de police et échéance requis'; end if;
  insert into insurance_policies (company_id, vehicle_id, owner_id, insurer, policy_no, kind, starts_on, ends_on, document_url)
  values (v.company_id, v.id, auth.uid(), trim(p_insurer), trim(p_policy), coalesce(p_kind, 'rc'), p_starts, p_ends, p_doc)
  returning * into p;
  return p;
end $$;

create table if not exists accidents (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null references companies(id) on delete cascade,
  vehicle_id       uuid references vehicles(id) on delete set null,
  driver_id        uuid references drivers(id) on delete set null,
  ride_id          uuid references ride_requests(id) on delete set null,
  alert_id         uuid references safety_alerts(id) on delete set null,
  occurred_at      timestamptz not null default now(),
  lat              double precision,
  lng              double precision,
  place            text,
  severity         text not null default 'material' check (severity in ('minor', 'material', 'injury', 'serious')),
  at_fault         text not null default 'unknown' check (at_fault in ('driver', 'third_party', 'shared', 'unknown')),
  description      text,
  third_party      text,
  police_report_no text,
  injuries         int not null default 0,
  photos           text[] not null default '{}',
  policy_id        uuid references insurance_policies(id) on delete set null,
  claim_status     text not null default 'to_declare' check (claim_status in ('none', 'to_declare', 'declared', 'in_review', 'accepted', 'refused', 'paid')),
  claim_ref        text,
  claim_amount     numeric(12,2),
  paid_amount      numeric(12,2),
  status           text not null default 'open' check (status in ('open', 'closed')),
  reported_by      uuid references profiles(id),
  created_at       timestamptz not null default now()
);
create index if not exists accidents_driver on accidents (driver_id, occurred_at);
alter table accidents enable row level security;
create policy accidents_staff on accidents for all using (is_staff_of(company_id)) with check (is_staff_of(company_id));
create policy accidents_driver on accidents for select using (driver_id = auth.uid());
create policy accidents_owner on accidents for select using (exists (select 1 from vehicles v where v.id = vehicle_id and v.owner_id = auth.uid()));
grant select, insert, update, delete on accidents to authenticated;

-- Police valable aujourd'hui pour un véhicule (la sienne, sinon la police de flotte de la compagnie)
create or replace function vehicle_policy(p_vehicle uuid, p_on date default current_date) returns uuid
language sql stable security definer set search_path = public as $$
  select p.id from insurance_policies p join vehicles v on v.id = p_vehicle
  where p.company_id = v.company_id and (p.vehicle_id = v.id or p.vehicle_id is null)
    and coalesce(p.starts_on, p_on) <= p_on and p.ends_on >= p_on
  order by (p.vehicle_id is null), p.ends_on desc limit 1
$$;

-- Déclaration d'accident par le chauffeur, depuis l'app (avec photos)
create or replace function report_accident(p_severity text, p_description text, p_lat double precision default null, p_lng double precision default null,
    p_third_party text default null, p_police text default null, p_injuries int default 0, p_photos text[] default '{}', p_ride uuid default null,
    p_at_fault text default 'unknown')
returns accidents language plpgsql security definer set search_path = public as $$
declare d drivers; a assignments; x accidents;
begin
  select * into d from drivers where id = auth.uid();
  if d.id is null then raise exception 'Réservé aux chauffeurs'; end if;
  select * into a from assignments where driver_id = d.id and status = 'in_progress' order by started_at desc limit 1;
  insert into accidents (company_id, vehicle_id, driver_id, ride_id, lat, lng, severity, at_fault, description, third_party,
                         police_report_no, injuries, photos, policy_id, reported_by)
  values (d.company_id, a.vehicle_id, d.id, p_ride, p_lat, p_lng, coalesce(p_severity, 'material'), coalesce(p_at_fault, 'unknown'), p_description,
          p_third_party, p_police, greatest(0, coalesce(p_injuries, 0)), coalesce(p_photos, '{}'),
          case when a.vehicle_id is not null then vehicle_policy(a.vehicle_id) end, auth.uid())
  returning * into x;
  -- alerte immédiate à la régulation (comme le bouton SOS)
  insert into safety_alerts (company_id, user_id, ride_id, kind, lat, lng, note)
  values (d.company_id, auth.uid(), p_ride, 'accident', p_lat, p_lng, left('Accident ' || coalesce(p_severity, '') || ' · ' || coalesce(p_description, ''), 300));
  return x;
end $$;

-- Une alerte « accident » levée depuis le bouton SOS crée aussi la fiche d'accident
create or replace function accident_from_alert() returns trigger
language plpgsql security definer set search_path = public as $$
declare a assignments;
begin
  if new.kind <> 'accident' or new.company_id is null then return new; end if;
  if exists (select 1 from accidents x where x.driver_id = new.user_id and x.created_at > now() - interval '10 minutes') then return new; end if;
  if not exists (select 1 from drivers where id = new.user_id) then return new; end if;
  select * into a from assignments where driver_id = new.user_id and status = 'in_progress' order by started_at desc limit 1;
  insert into accidents (company_id, vehicle_id, driver_id, ride_id, alert_id, lat, lng, description, policy_id, reported_by)
  values (new.company_id, a.vehicle_id, new.user_id, new.ride_id, new.id, new.lat, new.lng, new.note,
          case when a.vehicle_id is not null then vehicle_policy(a.vehicle_id) end, new.user_id);
  return new;
end $$;
create or replace trigger safety_accident after insert on safety_alerts for each row execute function accident_from_alert();

-- Alertes de conformité : assurances échues ou proches de l'échéance, véhicule sans assurance,
-- contrôle technique, permis, accident non déclaré à l'assureur
create or replace view v_compliance_alerts with (security_invoker = true) as
with lastpol as (
  select distinct on (p.vehicle_id) p.* from insurance_policies p where p.vehicle_id is not null order by p.vehicle_id, p.ends_on desc
)
select v.company_id, 'insurance' as kind,
       case when lp.ends_on < current_date then 'critical' else 'warning' end as level,
       'Assurance ' || lp.insurer || ' n° ' || lp.policy_no || case when lp.ends_on < current_date then ' échue' else ' arrive à échéance' end as title,
       coalesce(v.plate, v.fleet_number) as subject, lp.ends_on as due_on, v.id as vehicle_id, null::uuid as driver_id, v.owner_id, lp.id as ref_id
from vehicles v join lastpol lp on lp.vehicle_id = v.id
where v.approval = 'approved' and lp.ends_on < current_date + 30
  and not exists (select 1 from insurance_policies f where f.company_id = v.company_id and f.vehicle_id is null and f.ends_on >= current_date + 30)
union all
select v.company_id, 'no_insurance', 'critical', 'Aucune assurance enregistrée', coalesce(v.plate, v.fleet_number), null, v.id, null, v.owner_id, null
from vehicles v
where v.approval = 'approved' and v.status <> 'out_of_service'
  and not exists (select 1 from insurance_policies p where p.company_id = v.company_id and (p.vehicle_id = v.id or p.vehicle_id is null))
union all
select v.company_id, 'inspection', case when v.inspection_expiry < current_date then 'critical' else 'warning' end,
       'Contrôle technique ' || case when v.inspection_expiry < current_date then 'expiré' else 'à renouveler' end,
       coalesce(v.plate, v.fleet_number), v.inspection_expiry, v.id, null, v.owner_id, null
from vehicles v where v.approval = 'approved' and v.inspection_expiry < current_date + 30
union all
select d.company_id, 'license', case when d.license_expiry < current_date then 'critical' else 'warning' end,
       'Permis ' || case when d.license_expiry < current_date then 'expiré' else 'à renouveler' end,
       p.full_name, d.license_expiry, null, d.id, null, null
from drivers d join profiles p on p.id = d.id where d.status = 'active' and d.license_expiry < current_date + 30
union all
select a.company_id, 'claim', case when a.severity in ('injury', 'serious') then 'critical' else 'warning' end,
       'Accident du ' || to_char(a.occurred_at at time zone 'Africa/Brazzaville', 'DD/MM') || ' non déclaré à l’assureur',
       coalesce((select coalesce(x.plate, x.fleet_number) from vehicles x where x.id = a.vehicle_id), 'Véhicule non précisé'),
       (a.occurred_at + interval '5 days')::date, a.vehicle_id, a.driver_id,
       (select x.owner_id from vehicles x where x.id = a.vehicle_id), a.id
from accidents a where a.status = 'open' and a.claim_status = 'to_declare' and a.severity <> 'minor';
grant select on v_compliance_alerts to authenticated;

-- Notifications des alertes (SMS aux administrateurs, au propriétaire et au chauffeur), une fois par alerte et par palier
create table if not exists compliance_notices (key text primary key, sent_on date not null default current_date);
alter table compliance_notices enable row level security;

create or replace function compliance_notify() returns int
language plpgsql security definer set search_path = public as $$
declare r record; k text; n int := 0; adm uuid;
begin
  for r in select * from v_compliance_alerts loop
    k := r.kind || ':' || coalesce(r.ref_id, r.vehicle_id, r.driver_id)::text || ':' ||
         case when r.due_on is null or r.due_on <= current_date then 'due' when r.due_on <= current_date + 7 then '7' else '30' end;
    continue when exists (select 1 from compliance_notices where key = k);
    insert into compliance_notices (key) values (k);
    for adm in select id from profiles where company_id = r.company_id and role = 'company_admin' loop
      perform notify_user(adm, 'compliance', 'RIDE · ' || r.title || ' : ' || r.subject || coalesce(' (échéance ' || to_char(r.due_on, 'DD/MM/YYYY') || ')', '') || '.');
    end loop;
    if r.owner_id is not null then perform notify_user(r.owner_id, 'compliance', 'RIDE · ' || r.title || ' : ' || r.subject || coalesce(' (échéance ' || to_char(r.due_on, 'DD/MM/YYYY') || ')', '') || '.'); end if;
    if r.driver_id is not null and r.kind = 'license' then perform notify_user(r.driver_id, 'compliance', 'RIDE · votre permis est à renouveler avant le ' || to_char(r.due_on, 'DD/MM/YYYY') || '.'); end if;
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------------------
-- 4. Profil de risque et notation des chauffeurs
-- Score sur 100 (100 = risque le plus faible) : accidents des 12 derniers mois pondérés par la
-- gravité et la responsabilité, incidents, note des voyageurs, annulations, taux d'acceptation,
-- validité du permis, expérience. Classe A (faible) à D (très élevé).
-- ---------------------------------------------------------------------
create or replace view v_driver_risk with (security_invoker = true) as
with b as (
  select d.id as driver_id, d.company_id, p.full_name, d.modes, d.rating, d.license_expiry, d.status,
    (select count(*) from ride_requests r where r.driver_id = d.id and r.status = 'completed')::int as rides_total,
    (select count(*) from ride_requests r where r.driver_id = d.id and r.status = 'completed' and r.completed_at > now() - interval '90 days')::int as rides_90d,
    (select count(*) from ride_requests r where r.driver_id = d.id and r.status = 'cancelled' and r.requested_at > now() - interval '90 days')::int as cancels_90d,
    (select round(avg(r.driver_rating)::numeric, 2) from ride_requests r where r.driver_id = d.id and r.driver_rating is not null) as stars,
    (select count(*) from ride_requests r where r.driver_id = d.id and r.driver_rating is not null)::int as ratings_count,
    (select count(*) from ride_requests r where r.driver_id = d.id and r.driver_rating <= 2)::int as low_ratings,
    (select count(*) from accidents a where a.driver_id = d.id and a.occurred_at > now() - interval '12 months')::int as accidents_12m,
    (select count(*) from accidents a where a.driver_id = d.id and a.occurred_at > now() - interval '12 months' and a.at_fault in ('driver', 'shared'))::int as at_fault_12m,
    coalesce((select sum(case a.severity when 'minor' then 8 when 'material' then 15 when 'injury' then 25 else 40 end
                          * case a.at_fault when 'driver' then 1 when 'shared' then 0.6 when 'unknown' then 0.5 else 0.15 end)
              from accidents a where a.driver_id = d.id and a.occurred_at > now() - interval '12 months'), 0) as accident_pts,
    (select count(*) from safety_alerts s where s.user_id = d.id and s.kind = 'incident' and s.created_at > now() - interval '12 months')::int as incidents_12m,
    (select round(100.0 * count(*) filter (where r.requested_at > now() - interval '30 days') /
       nullif(count(*) filter (where r.requested_at > now() - interval '30 days') +
              (select count(*) from ride_declines x where x.driver_id = d.id and x.at > now() - interval '30 days'), 0))
       from ride_requests r where r.driver_id = d.id) as acceptance_pct
  from drivers d join profiles p on p.id = d.id
), s as (
  select b.*,
    least(60, b.accident_pts) as p_accidents,
    least(15, 3 * b.incidents_12m) as p_incidents,
    case when b.ratings_count >= 3 then least(20, greatest(0, 4.6 - b.stars) * 25 + least(10, 2 * b.low_ratings)) else 0 end as p_rating,
    case when b.rides_90d + b.cancels_90d >= 10 then least(15, greatest(0, b.cancels_90d::numeric / (b.rides_90d + b.cancels_90d) - 0.05) * 100) else 0 end as p_cancels,
    case when b.acceptance_pct is not null and b.acceptance_pct < 60 then least(10, (60 - b.acceptance_pct) / 3) else 0 end as p_acceptance,
    case when b.license_expiry is null then 10 when b.license_expiry < current_date then 25 when b.license_expiry < current_date + 30 then 5 else 0 end as p_license,
    least(5, b.rides_total / 200.0) as bonus_experience
  from b
)
select s.driver_id, s.company_id, s.full_name, s.modes, s.status, s.stars, s.ratings_count, s.rides_total, s.rides_90d, s.cancels_90d,
       s.accidents_12m, s.at_fault_12m, s.incidents_12m, s.acceptance_pct, s.license_expiry,
       greatest(0, least(100, round(100 - s.p_accidents - s.p_incidents - s.p_rating - s.p_cancels - s.p_acceptance - s.p_license + s.bonus_experience)))::int as risk_score,
       case when 100 - s.p_accidents - s.p_incidents - s.p_rating - s.p_cancels - s.p_acceptance - s.p_license + s.bonus_experience >= 85 then 'A'
            when 100 - s.p_accidents - s.p_incidents - s.p_rating - s.p_cancels - s.p_acceptance - s.p_license + s.bonus_experience >= 70 then 'B'
            when 100 - s.p_accidents - s.p_incidents - s.p_rating - s.p_cancels - s.p_acceptance - s.p_license + s.bonus_experience >= 50 then 'C' else 'D' end as risk_grade,
       (s.rides_total < 20 and s.accidents_12m = 0) as is_new,
       jsonb_build_object('accidents', round(s.p_accidents, 1), 'incidents', s.p_incidents, 'note', round(s.p_rating, 1),
         'annulations', round(s.p_cancels, 1), 'acceptation', round(s.p_acceptance, 1), 'permis', s.p_license,
         'experience', round(s.bonus_experience, 1)) as factors
from s;
grant select on v_driver_risk to authenticated;

-- Le propriétaire voit la classe de risque des chauffeurs qui conduisent ses véhicules (sans le détail)
create or replace function my_vehicle_drivers(p_days int default 30)
returns table (vehicle_id uuid, driver_id uuid, full_name text, services int, last_service timestamptz, stars numeric, risk_grade text, risk_score int)
language sql stable security definer set search_path = public as $$
  select a.vehicle_id, a.driver_id, p.full_name, count(*)::int, max(a.starts_at), r.stars, r.risk_grade, r.risk_score
  from assignments a join vehicles v on v.id = a.vehicle_id and v.owner_id = auth.uid()
  join profiles p on p.id = a.driver_id
  left join lateral (select x.stars, x.risk_grade, x.risk_score from v_driver_risk x where x.driver_id = a.driver_id) r on true
  where a.starts_at > now() - make_interval(days => greatest(1, least(p_days, 366)))
  group by a.vehicle_id, a.driver_id, p.full_name, r.stars, r.risk_grade, r.risk_score
$$;

-- Droits : les fonctions internes ne sont pas appelables depuis l'API
revoke execute on function check_vehicle_approved(), touch_application(), accident_from_alert(), compliance_notify() from public, anon, authenticated;
revoke execute on function list_operators(uuid), become_fleet_owner(text, text, uuid, text),
  submit_my_vehicle(uuid, uuid, transport_mode, text, text, int, text, energy_type, int, date, text, text),
  update_my_vehicle(uuid, date, text, text, text), review_vehicle(uuid, boolean, numeric, text),
  vehicle_revenue(int, uuid, uuid), submit_driver_application(), review_driver_application(uuid, text, text),
  add_my_policy(uuid, text, text, text, date, date, text), vehicle_policy(uuid, date),
  report_accident(text, text, double precision, double precision, text, text, int, text[], uuid, text), my_vehicle_drivers(int)
  from public, anon;
grant execute on function list_operators(uuid), become_fleet_owner(text, text, uuid, text),
  submit_my_vehicle(uuid, uuid, transport_mode, text, text, int, text, energy_type, int, date, text, text),
  update_my_vehicle(uuid, date, text, text, text), review_vehicle(uuid, boolean, numeric, text),
  vehicle_revenue(int, uuid, uuid), submit_driver_application(), review_driver_application(uuid, text, text),
  add_my_policy(uuid, text, text, text, date, date, text), vehicle_policy(uuid, date),
  report_accident(text, text, double precision, double precision, text, text, int, text[], uuid, text), my_vehicle_drivers(int)
  to authenticated;
