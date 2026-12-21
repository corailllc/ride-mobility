-- =====================================================================
-- RIDE Mobility · base de données commune aux 4 applications
--   1. Super console Corail LLC      (rôle super_admin)
--   2. Console de la compagnie       (rôles company_admin, dispatcher)
--   3. App chauffeur                 (rôle driver)
--   4. App client                    (rôle passenger)
-- Cible : PostgreSQL 15+ sur Supabase (auth.users, auth.uid()).
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------
create type app_role as enum ('super_admin', 'company_admin', 'dispatcher', 'driver', 'passenger');
create type transport_mode as enum ('bus', 'taxi', 'navette', 'train', 'tram', 'scooter');
create type record_status as enum ('draft', 'active', 'suspended', 'archived');
create type fare_type as enum ('flat', 'distance', 'zone');
create type vehicle_status as enum ('available', 'in_service', 'maintenance', 'out_of_service');
create type energy_type as enum ('electric', 'hybrid', 'diesel', 'petrol');
create type assignment_status as enum ('planned', 'in_progress', 'completed', 'cancelled');
create type ride_status as enum ('requested', 'accepted', 'arrived', 'in_progress', 'completed', 'cancelled');
create type ticket_status as enum ('paid', 'active', 'expired', 'refunded');
create type payment_status as enum ('pending', 'succeeded', 'failed', 'refunded');
create type payment_purpose as enum ('ticket', 'pass', 'ride', 'wallet_topup');
create type pay_env as enum ('sandbox', 'production');

-- ---------------------------------------------------------------------
-- Référentiel géré par la super console Corail LLC
-- ---------------------------------------------------------------------
create table countries (
  id            uuid primary key default gen_random_uuid(),
  iso_code      char(2) not null unique,
  name          text not null,
  currency_code char(3) not null,
  timezone      text not null,
  phone_prefix  text not null,
  status        record_status not null default 'active',
  created_at    timestamptz not null default now()
);

create table companies (
  id                uuid primary key default gen_random_uuid(),
  country_id        uuid not null references countries(id),
  name              text not null,
  legal_id          text,
  contact_email     text,
  contact_phone     text,
  modes             transport_mode[] not null default '{}',
  status            record_status not null default 'active',
  created_at        timestamptz not null default now(),
  unique (country_id, name)
);

create table cities (
  id          uuid primary key default gen_random_uuid(),
  country_id  uuid not null references countries(id),
  name        text not null,
  lat         double precision not null,
  lng         double precision not null,
  status      record_status not null default 'active',
  created_by_company uuid references companies(id),
  created_at  timestamptz not null default now(),
  unique (country_id, name)
);

-- Les compagnies autorisées à exploiter une ville
create table company_cities (
  company_id uuid not null references companies(id) on delete cascade,
  city_id    uuid not null references cities(id) on delete cascade,
  primary key (company_id, city_id)
);

create table profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  role        app_role not null default 'passenger',
  company_id  uuid references companies(id),
  full_name   text,
  phone       text,
  city_id     uuid references cities(id),
  created_at  timestamptz not null default now(),
  constraint staff_needs_company check (
    role in ('super_admin', 'passenger') or company_id is not null)
);

create table stops (
  id          uuid primary key default gen_random_uuid(),
  city_id     uuid not null references cities(id) on delete cascade,
  code        text not null,
  name        text not null,
  lat         double precision not null,
  lng         double precision not null,
  modes       transport_mode[] not null default '{}',
  is_hub      boolean not null default false,
  has_kiosk   boolean not null default false,
  status      record_status not null default 'active',
  unique (city_id, code)
);

-- Correspondances multimodales entre deux arrêts (à pied)
create table transfers (
  id            uuid primary key default gen_random_uuid(),
  from_stop_id  uuid not null references stops(id) on delete cascade,
  to_stop_id    uuid not null references stops(id) on delete cascade,
  walk_minutes  int not null check (walk_minutes >= 0),
  note          text,
  unique (from_stop_id, to_stop_id),
  check (from_stop_id <> to_stop_id)
);

-- Tarification : company_id NULL = règle de la ville fixée par Corail,
-- company_id renseigné = règle propre à la compagnie (prioritaire).
create table fare_policies (
  id                   uuid primary key default gen_random_uuid(),
  city_id              uuid not null references cities(id) on delete cascade,
  company_id           uuid references companies(id) on delete cascade,
  mode                 transport_mode not null,
  fare_type            fare_type not null default 'flat',
  base_amount          numeric(12,2) not null check (base_amount >= 0),
  per_km               numeric(12,2) not null default 0,
  per_minute           numeric(12,2) not null default 0,
  min_amount           numeric(12,2) not null default 0,
  transfer_window_min  int not null default 90 check (transfer_window_min between 0 and 1440),
  valid_from           date not null default current_date,
  valid_to             date,
  status               record_status not null default 'active',
  created_at           timestamptz not null default now()
);
create unique index fare_policies_one_active
  on fare_policies (city_id, coalesce(company_id, '00000000-0000-0000-0000-000000000000'::uuid), mode)
  where status = 'active';

-- Abonnements (type Pass Navigo)
create table pass_products (
  id             uuid primary key default gen_random_uuid(),
  city_id        uuid not null references cities(id) on delete cascade,
  company_id     uuid references companies(id) on delete cascade,
  name           text not null,
  duration_days  int not null check (duration_days > 0),
  price          numeric(12,2) not null check (price >= 0),
  modes          transport_mode[] not null,
  status         record_status not null default 'active'
);

-- Intégration Corail Pay par compagnie. Les secrets (clé API, secret
-- de webhook) ne sont PAS stockés ici : ils vivent dans les secrets des
-- Edge Functions (CORAIL_PAY_API_KEY_<merchant>) ou dans Supabase Vault.
create table corail_pay_accounts (
  company_id      uuid primary key references companies(id) on delete cascade,
  merchant_id     text not null,
  environment     pay_env not null default 'sandbox',
  settlement_iban text,
  fee_percent     numeric(5,2) not null default 1.50,
  enabled         boolean not null default false,
  last_ping_at    timestamptz,
  updated_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Exploitation gérée par la console de la compagnie
-- ---------------------------------------------------------------------
create table lines (
  id                    uuid primary key default gen_random_uuid(),
  company_id            uuid not null references companies(id) on delete cascade,
  city_id               uuid not null references cities(id),
  code                  text not null,
  name                  text not null,
  mode                  transport_mode not null,
  color                 text not null default '#3f9446',
  headway_peak_min      int not null default 10,
  headway_offpeak_min   int not null default 20,
  first_departure       time not null default '05:30',
  last_departure        time not null default '21:30',
  status                record_status not null default 'draft',
  unique (company_id, city_id, code)
);

create table line_stops (
  line_id     uuid not null references lines(id) on delete cascade,
  seq         int not null check (seq >= 0),
  stop_id     uuid not null references stops(id),
  km          numeric(7,2) not null default 0,
  minutes     int not null default 0,
  primary key (line_id, seq)
);

create table vehicles (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null references companies(id) on delete cascade,
  city_id       uuid references cities(id),
  mode          transport_mode not null,
  fleet_number  text not null,
  plate         text,
  model         text,
  energy        energy_type not null default 'electric',
  capacity      int not null default 1,
  status        vehicle_status not null default 'available',
  battery_pct   int check (battery_pct between 0 and 100),
  last_lat      double precision,
  last_lng      double precision,
  last_seen_at  timestamptz,
  unique (company_id, fleet_number)
);

create table drivers (
  id            uuid primary key references profiles(id) on delete cascade,
  company_id    uuid not null references companies(id) on delete cascade,
  modes         transport_mode[] not null,
  license_no    text,
  license_expiry date,
  status        record_status not null default 'active',
  rating        numeric(3,2)
);

-- Dispatching : un chauffeur, un véhicule, éventuellement une ligne
create table assignments (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references companies(id) on delete cascade,
  driver_id    uuid not null references drivers(id),
  vehicle_id   uuid not null references vehicles(id),
  line_id      uuid references lines(id),
  starts_at    timestamptz not null,
  ends_at      timestamptz not null,
  status       assignment_status not null default 'planned',
  started_at   timestamptz,
  ended_at     timestamptz,
  passengers   int not null default 0,
  check (ends_at > starts_at)
);

-- Courses à la demande (taxi, scooter)
create table ride_requests (
  id              uuid primary key default gen_random_uuid(),
  city_id         uuid not null references cities(id),
  company_id      uuid references companies(id),
  passenger_id    uuid not null references profiles(id),
  mode            transport_mode not null default 'taxi',
  pickup_label    text not null,
  pickup_lat      double precision not null,
  pickup_lng      double precision not null,
  dropoff_label   text not null,
  dropoff_lat     double precision not null,
  dropoff_lng     double precision not null,
  distance_km     numeric(7,2) not null,
  quoted_amount   numeric(12,2) not null,
  status          ride_status not null default 'requested',
  driver_id       uuid references drivers(id),
  vehicle_id      uuid references vehicles(id),
  payment_id      uuid,
  requested_at    timestamptz not null default now(),
  accepted_at     timestamptz,
  completed_at    timestamptz
);

-- ---------------------------------------------------------------------
-- Voyageurs : Go Pass, billets, abonnements, paiements, validations
-- ---------------------------------------------------------------------
create table go_passes (
  passenger_id  uuid primary key references profiles(id) on delete cascade,
  card_number   text not null unique default upper(substr(encode(gen_random_bytes(8), 'hex'), 1, 12)),
  qr_token      text not null unique default encode(gen_random_bytes(16), 'hex'),
  status        record_status not null default 'active',
  issued_at     timestamptz not null default now()
);

create table payments (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid references companies(id),
  passenger_id  uuid not null references profiles(id),
  amount        numeric(12,2) not null check (amount > 0),
  currency      char(3) not null,
  purpose       payment_purpose not null,
  reference_id  uuid,               -- billet, abonnement ou course
  provider      text not null default 'corail_pay',
  provider_ref  text unique,
  checkout_url  text,
  metadata      jsonb not null default '{}',
  status        payment_status not null default 'pending',
  created_at    timestamptz not null default now(),
  confirmed_at  timestamptz
);

-- Un billet ouvre une fenêtre de correspondances (franchise 90 min)
create table tickets (
  id                  uuid primary key default gen_random_uuid(),
  passenger_id        uuid not null references profiles(id),
  city_id             uuid not null references cities(id),
  company_id          uuid references companies(id),
  amount              numeric(12,2) not null,
  currency            char(3) not null,
  transfer_window_min int not null,
  status              ticket_status not null default 'paid',
  payment_id          uuid references payments(id),
  first_validated_at  timestamptz,
  window_ends_at      timestamptz,
  created_at          timestamptz not null default now()
);

create table passenger_passes (
  id            uuid primary key default gen_random_uuid(),
  passenger_id  uuid not null references profiles(id),
  product_id    uuid not null references pass_products(id),
  starts_at     timestamptz not null default now(),
  ends_at       timestamptz not null,
  status        ticket_status not null default 'paid',
  payment_id    uuid references payments(id)
);

create table validations (
  id            uuid primary key default gen_random_uuid(),
  passenger_id  uuid not null references profiles(id),
  ticket_id     uuid references tickets(id),
  pass_id       uuid references passenger_passes(id),
  assignment_id uuid references assignments(id),
  vehicle_id    uuid references vehicles(id),
  line_id       uuid references lines(id),
  stop_id       uuid references stops(id),
  mode          transport_mode not null,
  kind          text not null check (kind in ('pass', 'first', 'transfer')),
  validated_at  timestamptz not null default now()
);

create table audit_log (
  id          bigint generated always as identity primary key,
  actor_id    uuid,
  action      text not null,
  entity      text not null,
  entity_id   uuid,
  detail      jsonb,
  at          timestamptz not null default now()
);

-- Index utiles
create index on stops (city_id);
create index on lines (company_id, city_id);
create index on line_stops (stop_id);
create index on vehicles (company_id, status);
create index on assignments (driver_id, starts_at);
create index on assignments (company_id, starts_at);
create index on ride_requests (city_id, status);
create index on tickets (passenger_id, created_at desc);
create index on validations (passenger_id, validated_at desc);
create index on payments (passenger_id, created_at desc);
