-- =====================================================================
-- Vues de lecture pour les apps (elles respectent la RLS de l'appelant)
-- =====================================================================

create view v_companies with (security_invoker = true) as
select c.*, co.name as country_name, co.currency_code,
       (select count(*) from company_cities cc where cc.company_id = c.id) as cities_count
from companies c join countries co on co.id = c.country_id;

create view v_cities with (security_invoker = true) as
select ci.*, co.name as country_name, co.currency_code, cr.name as created_by_name,
       (select count(*) from stops s where s.city_id = ci.id) as stops_count,
       (select count(*) from lines l where l.city_id = ci.id) as lines_count
from cities ci join countries co on co.id = ci.country_id
left join companies cr on cr.id = ci.created_by_company;

create view v_stops with (security_invoker = true) as
select s.*, ci.name as city_name from stops s join cities ci on ci.id = s.city_id;

create view v_transfers with (security_invoker = true) as
select t.*, a.name as from_name, b.name as to_name, a.city_id, ci.name as city_name
from transfers t join stops a on a.id = t.from_stop_id join stops b on b.id = t.to_stop_id
join cities ci on ci.id = a.city_id;

create view v_fare_policies with (security_invoker = true) as
select f.*, ci.name as city_name, co.name as company_name, ct.currency_code
from fare_policies f join cities ci on ci.id = f.city_id join countries ct on ct.id = ci.country_id
left join companies co on co.id = f.company_id;

create view v_pass_products with (security_invoker = true) as
select p.*, ci.name as city_name, co.name as company_name, ct.currency_code
from pass_products p join cities ci on ci.id = p.city_id join countries ct on ct.id = ci.country_id
left join companies co on co.id = p.company_id;

create view v_corail_pay with (security_invoker = true) as
select a.*, c.name as company_name from corail_pay_accounts a join companies c on c.id = a.company_id;

create view v_lines with (security_invoker = true) as
select l.*, ci.name as city_name,
       (select count(*) from line_stops ls where ls.line_id = l.id) as stops_count,
       (select max(km) from line_stops ls where ls.line_id = l.id) as length_km,
       (select max(minutes) from line_stops ls where ls.line_id = l.id) as duration_min
from lines l join cities ci on ci.id = l.city_id;

create view v_line_stops with (security_invoker = true) as
select ls.*, s.code as stop_code, s.name as stop_name, s.lat, s.lng, s.is_hub, l.color, l.code as line_code
from line_stops ls join stops s on s.id = ls.stop_id join lines l on l.id = ls.line_id;

create view v_drivers with (security_invoker = true) as
select d.*, p.full_name, p.phone from drivers d join profiles p on p.id = d.id;

create view v_assignments with (security_invoker = true) as
select a.*, p.full_name as driver_name, v.fleet_number, v.mode as vehicle_mode, v.capacity,
       l.code as line_code, l.name as line_name, l.color as line_color, v.city_id
from assignments a join profiles p on p.id = a.driver_id join vehicles v on v.id = a.vehicle_id
left join lines l on l.id = a.line_id;

create view v_rides with (security_invoker = true) as
select r.*, p.full_name as passenger_name, p.phone as passenger_phone, v.fleet_number
from ride_requests r left join profiles p on p.id = r.passenger_id
left join vehicles v on v.id = r.vehicle_id;

create view v_payments with (security_invoker = true) as
select pa.*, p.full_name as passenger_name, c.name as company_name
from payments pa left join profiles p on p.id = pa.passenger_id left join companies c on c.id = pa.company_id;

create view v_validations with (security_invoker = true) as
select va.*, l.code as line_code, v.fleet_number, s.name as stop_name, a.company_id
from validations va left join lines l on l.id = va.line_id left join vehicles v on v.id = va.vehicle_id
left join stops s on s.id = va.stop_id left join assignments a on a.id = va.assignment_id;

create view v_my_passes with (security_invoker = true) as
select pp.*, pr.name as product_name, pr.modes, pr.city_id
from passenger_passes pp join pass_products pr on pr.id = pp.product_id;

-- v_profiles lit auth.users (e-mail) : vue exécutée avec les droits du
-- propriétaire, filtrée explicitement comme la RLS de profiles.
create view v_profiles as
select p.*, c.name as company_name, u.email
from profiles p left join companies c on c.id = p.company_id left join auth.users u on u.id = p.id
where p.id = auth.uid() or is_super_admin() or (p.company_id is not null and is_staff_of(p.company_id));
