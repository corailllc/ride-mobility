-- =====================================================================
-- Comptes pré-attribués : Corail ou une compagnie prépare un accès par e-mail
-- (rôle, compagnie, métier de chauffeur, véhicule). La personne crée elle-même
-- son mot de passe en s'inscrivant avec cet e-mail : le rôle s'applique alors
-- automatiquement. Aucun mot de passe n'est stocké ici.
-- =====================================================================
create table if not exists account_provisioning (
  email          text primary key check (email = lower(email)),
  role           app_role not null,
  company_id     uuid references companies(id) on delete cascade,
  full_name      text,
  driver_modes   transport_mode[],
  vehicle_fleet  text,          -- numéro de parc du véhicule habituel
  line_code      text,          -- ligne habituelle (bus)
  label          text,          -- description lisible (« Chauffeur bus Ouesso »)
  claimed_at     timestamptz,
  created_at     timestamptz not null default now(),
  check (role in ('super_admin', 'passenger') or company_id is not null)
);
alter table account_provisioning enable row level security;
create policy provisioning_super on account_provisioning for all using (is_super_admin()) with check (is_super_admin());
create policy provisioning_admin on account_provisioning for all
  using (is_admin_of(company_id)) with check (is_admin_of(company_id) and role <> 'super_admin');

-- Planifie 30 jours de services (5 h – 22 h, heure de Brazzaville) pour un chauffeur
create or replace function plan_driver_services(p_driver uuid, p_days int default 30) returns int
language plpgsql security definer set search_path = public as $$
declare pr account_provisioning; dr drivers; v uuid; l uuid; n int := 0; d date;
begin
  select * into dr from drivers where id = p_driver;
  select * into pr from account_provisioning where email = (select lower(email) from profiles where id = p_driver);
  if dr.id is null or pr.vehicle_fleet is null then return 0; end if;
  if auth.uid() is not null and not (is_super_admin() or is_admin_of(dr.company_id)) then raise exception 'Accès refusé'; end if;
  select id into v from vehicles where company_id = dr.company_id and fleet_number = pr.vehicle_fleet;
  select id into l from lines where company_id = dr.company_id and code = pr.line_code;
  if v is null then return 0; end if;
  for d in select generate_series((now() at time zone 'Africa/Brazzaville')::date,
                                  (now() at time zone 'Africa/Brazzaville')::date + p_days - 1, interval '1 day')::date loop
    if not exists (select 1 from assignments a where a.driver_id = p_driver
                   and (a.starts_at at time zone 'Africa/Brazzaville')::date = d) then
      insert into assignments (company_id, driver_id, vehicle_id, line_id, starts_at, ends_at)
      values (dr.company_id, p_driver, v, l,
              (d + time '05:00') at time zone 'Africa/Brazzaville', (d + time '22:00') at time zone 'Africa/Brazzaville');
      n := n + 1;
    end if;
  end loop;
  return n;
end $$;

create or replace function apply_account_provisioning() returns trigger
language plpgsql security definer set search_path = public as $$
declare pr account_provisioning;
begin
  select * into pr from account_provisioning where email = lower(new.email) and claimed_at is null;
  if pr.email is null then return new; end if;
  update profiles set role = pr.role, company_id = pr.company_id,
         full_name = coalesce(nullif(new.full_name, ''), pr.full_name)
   where id = new.id;
  if pr.role = 'driver' then
    insert into drivers (id, company_id, modes) values (new.id, pr.company_id, coalesce(pr.driver_modes, '{taxi}'))
    on conflict (id) do nothing;
    perform plan_driver_services(new.id);
  end if;
  update account_provisioning set claimed_at = now() where email = pr.email;
  return new;
end $$;

drop trigger if exists profiles_provisioning on profiles;
create trigger profiles_provisioning after insert on profiles
  for each row execute function apply_account_provisioning();

revoke execute on function apply_account_provisioning() from public, anon, authenticated;
revoke execute on function plan_driver_services(uuid, int) from public, anon;
grant execute on function plan_driver_services(uuid, int) to authenticated;
grant select, insert, update, delete on account_provisioning to authenticated;
