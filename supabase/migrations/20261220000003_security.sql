-- =====================================================================
-- Sécurité par ligne (RLS) : chaque application ne voit que ses données
-- =====================================================================

do $$
declare t text;
begin
  foreach t in array array['countries','companies','cities','company_cities','profiles','stops',
    'transfers','fare_policies','pass_products','corail_pay_accounts','lines','line_stops',
    'vehicles','drivers','assignments','ride_requests','go_passes','payments','tickets',
    'passenger_passes','validations','audit_log']
  loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

-- Référentiel public (lecture pour tous, écriture Corail) -------------
create policy countries_read on countries for select using (status = 'active' or is_super_admin());
create policy countries_write on countries for all using (is_super_admin()) with check (is_super_admin());

create policy companies_read on companies for select
  using (status = 'active' or is_super_admin() or id = my_company());
create policy companies_write on companies for all using (is_super_admin()) with check (is_super_admin());

create policy cities_read on cities for select
  using (status = 'active' or is_super_admin() or created_by_company = my_company() or operates_city(id));
create policy cities_insert on cities for insert
  with check (is_super_admin() or (created_by_company = my_company() and is_admin_of(my_company())
                                   and status = 'draft'));
create policy cities_update on cities for update
  using (is_super_admin() or (created_by_company = my_company() and is_admin_of(my_company())))
  with check (is_super_admin() or status in ('draft', 'archived'));
create policy cities_delete on cities for delete using (is_super_admin());

create policy company_cities_read on company_cities for select using (true);
create policy company_cities_write on company_cities for all using (is_super_admin()) with check (is_super_admin());

-- Arrêts et correspondances : Corail ou compagnies exploitant la ville
create policy stops_read on stops for select using (status = 'active' or operates_city(city_id));
create policy stops_write on stops for all using (operates_city(city_id)) with check (operates_city(city_id));

create policy transfers_read on transfers for select using (true);
create policy transfers_write on transfers for all
  using (operates_city((select city_id from stops where id = from_stop_id)))
  with check (operates_city((select city_id from stops where id = from_stop_id))
              and operates_city((select city_id from stops where id = to_stop_id)));

-- Tarifs : ville (Corail) ou compagnie (admin de la compagnie)
create policy fares_read on fare_policies for select
  using (status = 'active' or is_super_admin() or is_staff_of(company_id));
create policy fares_write on fare_policies for all
  using (is_super_admin() or (company_id is not null and is_admin_of(company_id)))
  with check (is_super_admin() or (company_id is not null and is_admin_of(company_id)
                                    and operates_city(city_id)));

create policy passes_read on pass_products for select
  using (status = 'active' or is_super_admin() or is_staff_of(company_id));
create policy passes_write on pass_products for all
  using (is_super_admin() or (company_id is not null and is_admin_of(company_id)))
  with check (is_super_admin() or (company_id is not null and is_admin_of(company_id)));

-- Corail Pay : réglé par Corail, consultable par l'admin de la compagnie
create policy cpay_read on corail_pay_accounts for select using (is_admin_of(company_id));
create policy cpay_write on corail_pay_accounts for all using (is_super_admin()) with check (is_super_admin());

-- Profils ------------------------------------------------------------
create policy profiles_self on profiles for select
  using (id = auth.uid() or is_super_admin() or (company_id is not null and is_staff_of(company_id)));
create policy profiles_rider_for_driver on profiles for select
  using (exists (select 1 from ride_requests r where r.passenger_id = profiles.id and r.driver_id = auth.uid()));
create policy profiles_update_self on profiles for update using (id = auth.uid()) with check (id = auth.uid());
create policy profiles_update_staff on profiles for update
  using (is_super_admin() or (company_id is not null and is_admin_of(company_id)))
  with check (is_super_admin() or (company_id is not null and is_admin_of(company_id)));

-- Exploitation de la compagnie --------------------------------------
create policy lines_read on lines for select using (status = 'active' or is_staff_of(company_id));
create policy lines_write on lines for all using (is_staff_of(company_id))
  with check (is_staff_of(company_id) and operates_city(city_id));

create policy line_stops_read on line_stops for select using (true);
create policy line_stops_write on line_stops for all
  using (is_staff_of((select company_id from lines where id = line_id)))
  with check (is_staff_of((select company_id from lines where id = line_id)));

create policy vehicles_staff on vehicles for all using (is_staff_of(company_id)) with check (is_staff_of(company_id));
create policy vehicles_driver on vehicles for select
  using (exists (select 1 from assignments a where a.vehicle_id = vehicles.id and a.driver_id = auth.uid()));
-- Position des bus en service visible par les voyageurs (temps réel)
create policy vehicles_live on vehicles for select using (status = 'in_service' and mode <> 'taxi');

create policy drivers_read on drivers for select using (id = auth.uid() or is_staff_of(company_id));
create policy drivers_write on drivers for all using (is_admin_of(company_id)) with check (is_admin_of(company_id));

create policy assignments_staff on assignments for all
  using (is_staff_of(company_id)) with check (is_staff_of(company_id));
create policy assignments_driver on assignments for select using (driver_id = auth.uid());

-- Courses : le voyageur, le chauffeur, la régulation des villes exploitées
create policy rides_passenger on ride_requests for select using (passenger_id = auth.uid());
create policy rides_driver on ride_requests for select
  using (driver_id = auth.uid() or (status = 'requested' and exists (
    select 1 from drivers d join company_cities cc on cc.company_id = d.company_id
    where d.id = auth.uid() and cc.city_id = ride_requests.city_id and ride_requests.mode = any (d.modes))));
create policy rides_staff on ride_requests for select
  using (is_staff_of(company_id) or (status = 'requested' and operates_city(city_id)));

-- Voyageurs -----------------------------------------------------------
create policy gopass_self on go_passes for select using (passenger_id = auth.uid() or is_super_admin());

create policy payments_read on payments for select
  using (passenger_id = auth.uid() or is_staff_of(company_id));
create policy tickets_read on tickets for select
  using (passenger_id = auth.uid() or is_staff_of(company_id));
create policy ppasses_read on passenger_passes for select
  using (passenger_id = auth.uid() or is_super_admin()
         or is_staff_of((select company_id from pass_products where id = product_id)));
create policy validations_read on validations for select
  using (passenger_id = auth.uid()
         or is_staff_of((select company_id from assignments where id = assignment_id)));

create policy audit_read on audit_log for select using (is_super_admin());

-- Écritures sensibles uniquement par fonctions (security definer) :
-- payments, tickets, passenger_passes, validations, go_passes, ride_requests.

-- Temps réel : positions des véhicules, courses, services
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table vehicles, ride_requests, assignments;
  end if;
end $$;
