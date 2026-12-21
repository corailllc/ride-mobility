-- =====================================================================
-- Identifiants de démonstration en production (Ride Mobility Congo)
-- Véhicules, partenaire hôtelier et comptes pré-attribués. Les mots de passe
-- ne sont jamais fixés ici : chaque compte est activé en s'inscrivant dans
-- l'app avec l'e-mail indiqué. Rejouable sans doublon.
-- =====================================================================
insert into vehicles (company_id, city_id, mode, fleet_number, model, energy, capacity, battery_pct)
select '00000000-0000-0000-0000-00000000a0c0', '00000000-0000-0000-0000-00000000b001', 'bus',
       'RB-' || lpad(n::text, 3, '0'), 'Bus électrique 12 m (modèle à confirmer)', 'electric', 80, 100
from generate_series(1, 6) n
where not exists (select 1 from vehicles where company_id = '00000000-0000-0000-0000-00000000a0c0' and fleet_number = 'RB-' || lpad(n::text, 3, '0'));

insert into vehicles (company_id, city_id, mode, fleet_number, model, energy, capacity)
select '00000000-0000-0000-0000-00000000a0c0', c::uuid, 'taxi', f, 'Berline électrique', 'electric', 4
from (values ('00000000-0000-0000-0000-00000000b001', 'RT-001'), ('00000000-0000-0000-0000-00000000b001', 'RT-002'),
             ('00000000-0000-0000-0000-00000000b002', 'RT-101'), ('00000000-0000-0000-0000-00000000b003', 'RT-201')) v(c, f)
where not exists (select 1 from vehicles where company_id = '00000000-0000-0000-0000-00000000a0c0' and fleet_number = f);

insert into clients (id, company_id, city_id, kind, name, contact_name, lat, lng, commission_pct, on_account) values
 ('00000000-0000-0000-0000-0000000c1001', '00000000-0000-0000-0000-00000000a0c0', '00000000-0000-0000-0000-00000000b001', 'venue',
  'Hôtel Résidence Ouesso (démo)', 'Réception', 1.61504, 16.04543, 10, true)
on conflict (id) do nothing;

insert into account_provisioning (email, role, company_id, full_name, driver_modes, vehicle_fleet, line_code, label) values
 ('jmaurynn@corail-holding.com',          'super_admin',   null, 'Jack Ondze · Corail LLC', null, null, null, 'Super console Corail LLC'),
 ('jmaurynn+admin@corail-holding.com',    'company_admin', '00000000-0000-0000-0000-00000000a0c0', 'Admin Ride Mobility Congo', null, null, null, 'Console compagnie · administrateur'),
 ('jmaurynn+regulation@corail-holding.com','dispatcher',   '00000000-0000-0000-0000-00000000a0c0', 'Régulation Ouesso', null, null, null, 'Console compagnie · régulateur'),
 ('jmaurynn+bus@corail-holding.com',      'driver',        '00000000-0000-0000-0000-00000000a0c0', 'Chauffeur bus démo', '{bus}', 'RB-001', '10', 'App chauffeur · bus ligne 10 Ouesso'),
 ('jmaurynn+taxi@corail-holding.com',     'driver',        '00000000-0000-0000-0000-00000000a0c0', 'Chauffeur taxi démo', '{taxi}', 'RT-001', null, 'App chauffeur · taxi Ouesso'),
 ('jmaurynn+taxibzv@corail-holding.com',  'driver',        '00000000-0000-0000-0000-00000000a0c0', 'Chauffeur taxi Brazzaville démo', '{taxi}', 'RT-101', null, 'App chauffeur · taxi Brazzaville'),
 ('jmaurynn+autocar@corail-holding.com',  'company_admin', '00000000-0000-0000-0000-00000000a0d3', 'Admin Trans-Congo (démo)', null, null, null, 'Console compagnie · autocar'),
 ('jmaurynn+voyageur@corail-holding.com', 'passenger',     null, 'Voyageur démo', null, null, null, 'App voyageur')
on conflict (email) do nothing;
