-- =====================================================================
-- Rémunération des chauffeurs (logique « Lyft »)
--  · Taxi (et moto-taxi) : le chauffeur touche le prix de la course moins la commission
--    de la plateforme (33 % par défaut ; péages reversés à 100 % au chauffeur).
--  · Bus, navette, métro, autocar : rémunération au service, à l'heure travaillée.
--  · Le chauffeur choisit quand il est payé : à la course (virement immédiat), chaque
--    semaine (lundi) ou chaque mois (le 1er), sur son compte Corail Pay.
--  · À l'enrôlement, il ouvre (ou relie) son compte Corail Pay dans son pays.
-- Les taux sont des HYPOTHÈSES modifiables par compagnie (console > Paie des chauffeurs).
-- =====================================================================

create table if not exists driver_pay_rules (
  id              uuid primary key default gen_random_uuid(),
  company_id      uuid references companies(id) on delete cascade,   -- null = règle par défaut
  mode            transport_mode not null,
  kind            text not null check (kind in ('commission', 'hourly')),
  platform_pct    numeric(5,2) not null default 0 check (platform_pct between 0 and 100),
  hourly_rate     numeric(12,2) not null default 0,
  currency        char(3),                                            -- null = devise du pays de la compagnie
  unique nulls not distinct (company_id, mode, currency)
);

alter table drivers add column if not exists payout_frequency text not null default 'weekly'
  check (payout_frequency in ('per_ride', 'weekly', 'monthly'));
alter table drivers add column if not exists corail_pay_account text;
alter table drivers add column if not exists wallet_status text not null default 'none'
  check (wallet_status in ('none', 'requested', 'active'));
alter table drivers add column if not exists wallet_country char(2);
alter table drivers add column if not exists wallet_requested_at timestamptz;

create table if not exists driver_payouts (
  id            uuid primary key default gen_random_uuid(),
  driver_id     uuid not null references drivers(id) on delete cascade,
  company_id    uuid not null references companies(id) on delete cascade,
  amount        numeric(12,2) not null check (amount > 0),
  currency      char(3) not null,
  frequency     text not null,
  period_start  timestamptz,
  period_end    timestamptz,
  account       text,
  status        text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'on_hold')),
  provider_ref  text,
  note          text,
  created_at    timestamptz not null default now(),
  sent_at       timestamptz
);

create table if not exists driver_earnings (
  id            uuid primary key default gen_random_uuid(),
  driver_id     uuid not null references drivers(id) on delete cascade,
  company_id    uuid not null references companies(id) on delete cascade,
  kind          text not null check (kind in ('ride', 'service', 'bonus', 'adjustment')),
  ride_id       uuid references ride_requests(id) on delete set null,
  assignment_id uuid references assignments(id) on delete set null,
  label         text,
  gross         numeric(12,2) not null,
  platform_fee  numeric(12,2) not null default 0,
  net           numeric(12,2) not null,
  currency      char(3) not null,
  earned_at     timestamptz not null default now(),
  payout_id     uuid references driver_payouts(id) on delete set null,
  unique (ride_id), unique (assignment_id)
);
create index if not exists driver_earnings_driver on driver_earnings (driver_id, earned_at desc);
create index if not exists driver_earnings_unpaid on driver_earnings (driver_id) where payout_id is null;
create index if not exists driver_payouts_driver on driver_payouts (driver_id, created_at desc);

-- Règles par défaut : commission 33 % sur le taxi ; bus 1 500 FCFA/h, navette 2 000 FCFA/h,
-- autocar 2 000 FCFA/h ; dans la région DMV (USD) : métro et bus 22 $/h.
insert into driver_pay_rules (company_id, mode, kind, platform_pct, hourly_rate, currency) values
 (null, 'taxi', 'commission', 33, 0, null), (null, 'scooter', 'commission', 33, 0, null),
 (null, 'bus', 'hourly', 0, 1500, null), (null, 'navette', 'hourly', 0, 2000, null),
 (null, 'autocar', 'hourly', 0, 2000, null), (null, 'train', 'hourly', 0, 2500, null), (null, 'metro', 'hourly', 0, 2500, null),
 (null, 'bus', 'hourly', 0, 22, 'USD'), (null, 'metro', 'hourly', 0, 26, 'USD')
on conflict do nothing;

create or replace function company_currency(p_company uuid) returns text
language sql stable security definer set search_path = public as $$
  select co.currency_code from companies c join countries co on co.id = c.country_id where c.id = p_company
$$;

create or replace function pay_rule_for(p_company uuid, p_mode transport_mode, p_cur text) returns driver_pay_rules
language sql stable security definer set search_path = public as $$
  select * from driver_pay_rules where mode = p_mode
    and (company_id = p_company or company_id is null) and (currency = p_cur or currency is null)
  order by (company_id is null), (currency is null) limit 1
$$;

-- Virement d'un solde : crée l'ordre de virement et y rattache les gains non payés.
-- Le transfert réel est fait par la fonction serveur corail-pay-payout (statut pending → sent).
create or replace function create_driver_payout(p_driver uuid, p_frequency text default null) returns driver_payouts
language plpgsql security definer set search_path = public as $$
declare d drivers; v_sum numeric; v_cur text; v_from timestamptz; v_to timestamptz; po driver_payouts;
begin
  select * into d from drivers where id = p_driver;
  if d.id is null then raise exception 'Chauffeur introuvable'; end if;
  if auth.uid() is not null and not (is_admin_of(d.company_id) or auth.uid() = p_driver) then raise exception 'Accès refusé'; end if;
  select sum(net), min(currency), min(earned_at), max(earned_at) into v_sum, v_cur, v_from, v_to
    from driver_earnings where driver_id = p_driver and payout_id is null;
  if coalesce(v_sum, 0) <= 0 then return null; end if;
  insert into driver_payouts (driver_id, company_id, amount, currency, frequency, period_start, period_end, account, status, note)
  values (p_driver, d.company_id, v_sum, v_cur, coalesce(p_frequency, d.payout_frequency), v_from, v_to, d.corail_pay_account,
          case when d.wallet_status = 'active' and d.corail_pay_account is not null then 'pending' else 'on_hold' end,
          case when d.wallet_status = 'active' and d.corail_pay_account is not null then null else 'En attente du compte Corail Pay du chauffeur' end)
  returning * into po;
  update driver_earnings set payout_id = po.id where driver_id = p_driver and payout_id is null;
  return po;
end $$;

-- Gain d'une course terminée (taxi) : prix − commission ; les péages vont au chauffeur.
create or replace function earn_on_ride() returns trigger
language plpgsql security definer set search_path = public as $$
declare d drivers; ru driver_pay_rules; v_cur text; v_tolls numeric; v_fee numeric; v_comp uuid;
begin
  if new.status <> 'completed' or old.status = 'completed' or new.driver_id is null or coalesce(new.quoted_amount, 0) <= 0 then return new; end if;
  select * into d from drivers where id = new.driver_id;
  if d.id is null then return new; end if;
  v_comp := coalesce(new.company_id, d.company_id);
  v_cur := coalesce(city_currency(new.city_id), company_currency(v_comp));
  ru := pay_rule_for(v_comp, new.mode, v_cur);
  v_tolls := coalesce((new.fare_breakdown->>'toll_total')::numeric, 0);
  -- commission arrondie à l'avantage du chauffeur (50 FCFA inférieurs, ou au cent)
  v_fee := (new.quoted_amount - v_tolls) * coalesce(ru.platform_pct, 33) / 100;
  v_fee := case when v_cur in ('XAF', 'XOF') then floor(v_fee / 50) * 50 else floor(v_fee * 100) / 100 end;
  insert into driver_earnings (driver_id, company_id, kind, ride_id, label, gross, platform_fee, net, currency)
  values (new.driver_id, v_comp, 'ride', new.id, coalesce(new.pickup_label, '') || ' → ' || coalesce(new.dropoff_label, ''),
          new.quoted_amount, v_fee, new.quoted_amount - v_fee, v_cur)
  on conflict (ride_id) do nothing;
  if d.payout_frequency = 'per_ride' then perform create_driver_payout(d.id, 'per_ride'); end if;
  return new;
end $$;
drop trigger if exists ride_earning on ride_requests;
create trigger ride_earning after update of status on ride_requests for each row execute function earn_on_ride();

-- Gain d'un service terminé (bus, navette, métro, autocar) : heures travaillées × taux horaire
create or replace function earn_on_service() returns trigger
language plpgsql security definer set search_path = public as $$
declare d drivers; v vehicles; ru driver_pay_rules; v_cur text; v_h numeric; v_amt numeric;
begin
  if new.status <> 'completed' or old.status = 'completed' or new.started_at is null then return new; end if;
  select * into v from vehicles where id = new.vehicle_id;
  if v.mode in ('taxi', 'scooter', 'bike') then return new; end if;    -- taxi : payé à la course
  select * into d from drivers where id = new.driver_id;
  v_cur := coalesce(city_currency(v.city_id), company_currency(new.company_id));
  ru := pay_rule_for(new.company_id, v.mode, v_cur);
  if ru.id is null or ru.hourly_rate <= 0 then return new; end if;
  v_h := greatest(0, extract(epoch from (coalesce(new.ended_at, now()) - new.started_at)) / 3600);
  v_amt := money_round(v_h * ru.hourly_rate, v_cur);
  if v_amt <= 0 then return new; end if;
  insert into driver_earnings (driver_id, company_id, kind, assignment_id, label, gross, platform_fee, net, currency)
  values (new.driver_id, new.company_id, 'service', new.id, 'Service ' || coalesce(v.fleet_number, '') || ' · ' || round(v_h, 1) || ' h', v_amt, 0, v_amt, v_cur)
  on conflict (assignment_id) do nothing;
  if d.payout_frequency = 'per_ride' then perform create_driver_payout(d.id, 'per_ride'); end if;
  return new;
end $$;
drop trigger if exists service_earning on assignments;
create trigger service_earning after update of status on assignments for each row execute function earn_on_service();

-- Échéances : chaque lundi (hebdomadaire) et chaque 1er du mois (mensuel)
create or replace function run_driver_payouts(p_frequency text) returns int
language plpgsql security definer set search_path = public as $$
declare d record; n int := 0;
begin
  if auth.uid() is not null and not is_super_admin() and not exists (select 1 from profiles where id = auth.uid() and role in ('company_admin', 'super_admin')) then
    raise exception 'Accès refusé'; end if;
  for d in select dr.id from drivers dr where dr.payout_frequency = p_frequency
      and (auth.uid() is null or is_admin_of(dr.company_id))
      and exists (select 1 from driver_earnings e where e.driver_id = dr.id and e.payout_id is null) loop
    perform create_driver_payout(d.id, p_frequency); n := n + 1;
  end loop;
  return n;
end $$;

-- Le chauffeur choisit quand il est payé
create or replace function set_my_payout_frequency(p_frequency text) returns drivers
language plpgsql security definer set search_path = public as $$
declare d drivers;
begin
  if p_frequency not in ('per_ride', 'weekly', 'monthly') then raise exception 'Fréquence inconnue'; end if;
  update drivers set payout_frequency = p_frequency where id = auth.uid() returning * into d;
  if d.id is null then raise exception 'Réservé aux chauffeurs'; end if;
  if p_frequency = 'per_ride' then perform create_driver_payout(d.id, 'per_ride'); end if;
  return d;
end $$;

-- Compte Corail Pay du chauffeur : relier un compte existant (numéro au format du pays,
-- ex. « CG 977 62 9385 ») ou demander l'ouverture d'un compte dans le pays de sa compagnie.
create or replace function link_my_corail_pay(p_account text) returns drivers
language plpgsql security definer set search_path = public as $$
declare d drivers; v_iso text; v_acc text;
begin
  select co.iso_code into v_iso from drivers dr join companies c on c.id = dr.company_id join countries co on co.id = c.country_id where dr.id = auth.uid();
  if v_iso is null then raise exception 'Réservé aux chauffeurs'; end if;
  v_acc := upper(regexp_replace(coalesce(p_account, ''), '\s', '', 'g'));
  if v_acc !~ '^[A-Z]{2}[0-9]{9}$' then raise exception 'Numéro de compte Corail Pay invalide (format : % 123 45 6789)', v_iso; end if;
  if left(v_acc, 2) <> v_iso then raise exception 'Ce compte n’est pas ouvert dans votre pays (%)', v_iso; end if;
  v_acc := left(v_acc, 2) || ' ' || substr(v_acc, 3, 3) || ' ' || substr(v_acc, 6, 2) || ' ' || substr(v_acc, 8, 4);
  update drivers set corail_pay_account = v_acc, wallet_status = 'active', wallet_country = v_iso where id = auth.uid() returning * into d;
  -- les virements en attente de compte repartent
  update driver_payouts set status = 'pending', account = v_acc, note = null where driver_id = d.id and status = 'on_hold';
  return d;
end $$;

create or replace function request_my_corail_pay() returns drivers
language plpgsql security definer set search_path = public as $$
declare d drivers; v_iso text;
begin
  select co.iso_code into v_iso from drivers dr join companies c on c.id = dr.company_id join countries co on co.id = c.country_id where dr.id = auth.uid();
  if v_iso is null then raise exception 'Réservé aux chauffeurs'; end if;
  update drivers set wallet_status = case when wallet_status = 'active' then 'active' else 'requested' end,
         wallet_country = v_iso, wallet_requested_at = now() where id = auth.uid() returning * into d;
  return d;
end $$;

-- Marquer un virement (fonction serveur corail-pay-payout ou trésorerie de la compagnie)
create or replace function mark_payout(p_payout uuid, p_status text, p_ref text default null) returns driver_payouts
language plpgsql security definer set search_path = public as $$
declare po driver_payouts;
begin
  select * into po from driver_payouts where id = p_payout;
  if po.id is null then raise exception 'Virement introuvable'; end if;
  if coalesce(auth.role(), '') <> 'service_role' and not coalesce(is_admin_of(po.company_id), false) then raise exception 'Accès refusé'; end if;
  if p_status not in ('sent', 'failed', 'pending') then raise exception 'Statut inconnu'; end if;
  update driver_payouts set status = p_status, provider_ref = coalesce(p_ref, provider_ref),
         sent_at = case when p_status = 'sent' then now() else sent_at end where id = p_payout returning * into po;
  if p_status = 'failed' then update driver_earnings set payout_id = null where payout_id = p_payout; end if;
  return po;
end $$;

-- Droits
alter table driver_pay_rules enable row level security;
alter table driver_earnings enable row level security;
alter table driver_payouts enable row level security;
create policy pay_rules_read on driver_pay_rules for select using (company_id is null or is_staff_of(company_id));
create policy pay_rules_admin on driver_pay_rules for all using (case when company_id is null then is_super_admin() else is_admin_of(company_id) end)
  with check (case when company_id is null then is_super_admin() else is_admin_of(company_id) end);
create policy earnings_read on driver_earnings for select using (driver_id = auth.uid() or is_admin_of(company_id));
create policy payouts_read on driver_payouts for select using (driver_id = auth.uid() or is_admin_of(company_id));
grant select on driver_pay_rules, driver_earnings, driver_payouts to authenticated;
grant insert, update, delete on driver_pay_rules to authenticated;
revoke execute on function create_driver_payout(uuid, text), run_driver_payouts(text), set_my_payout_frequency(text),
  link_my_corail_pay(text), request_my_corail_pay(), mark_payout(uuid, text, text) from public, anon;
grant execute on function create_driver_payout(uuid, text), run_driver_payouts(text), set_my_payout_frequency(text),
  link_my_corail_pay(text), request_my_corail_pay(), mark_payout(uuid, text, text) to authenticated, service_role;

-- Vue de paie (console) : soldes par chauffeur
create or replace view v_driver_pay with (security_invoker = true) as
select dr.id as driver_id, dr.company_id, p.full_name, dr.call_sign, dr.modes, dr.payout_frequency, dr.corail_pay_account, dr.wallet_status,
       dr.wallet_country, company_currency(dr.company_id) as currency,
       coalesce((select sum(net) from driver_earnings e where e.driver_id = dr.id and e.payout_id is null), 0) as balance,
       coalesce((select sum(net) from driver_earnings e where e.driver_id = dr.id and e.earned_at >= date_trunc('month', now())), 0) as month_net,
       coalesce((select sum(platform_fee) from driver_earnings e where e.driver_id = dr.id and e.earned_at >= date_trunc('month', now())), 0) as month_fees,
       (select max(sent_at) from driver_payouts po where po.driver_id = dr.id and po.status = 'sent') as last_paid_at
from drivers dr join profiles p on p.id = dr.id;
grant select on v_driver_pay to authenticated;
