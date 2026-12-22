-- =====================================================================
-- Autocars interurbains au départ de Brazzaville : Oyo, Owando, Ouesso (RN2),
-- Dolisie (RN1), et Pointe-Noire – Dolisie. Villes étapes ouvertes à l'autocar et au taxi.
-- Distances, durées, horaires et prix = HYPOTHÈSES à valider avec les opérateurs.
-- =====================================================================
insert into cities (id, country_id, name, lat, lng, status, launch_modes, launch_note) values
 ('00000000-0000-0000-0000-00000000b004', '00000000-0000-0000-0000-0000000000c9', 'Oyo', -1.1667, 15.9667, 'active', '{autocar,taxi}', 'Ville étape : autocars depuis Brazzaville'),
 ('00000000-0000-0000-0000-00000000b005', '00000000-0000-0000-0000-0000000000c9', 'Owando', -0.4819, 15.8999, 'active', '{autocar,taxi}', 'Ville étape : autocars depuis Brazzaville'),
 ('00000000-0000-0000-0000-00000000b006', '00000000-0000-0000-0000-0000000000c9', 'Dolisie', -4.1983, 12.6667, 'active', '{autocar,taxi}', 'Ville étape : autocars Brazzaville et Pointe-Noire')
on conflict (country_id, name) do update set status = 'active', launch_modes = (select array_agg(distinct m) from unnest(cities.launch_modes || excluded.launch_modes) m);
insert into stops (city_id, code, name, lat, lng, modes, is_hub, has_kiosk, kind) values
 ('00000000-0000-0000-0000-00000000b004', 'GRO', 'Gare routière d’Oyo', -1.1640, 15.9700, '{autocar,taxi}', true, false, 'bus_station'),
 ('00000000-0000-0000-0000-00000000b005', 'GRW', 'Gare routière d’Owando', -0.4800, 15.9030, '{autocar,taxi}', true, false, 'bus_station'),
 ('00000000-0000-0000-0000-00000000b006', 'GRD', 'Gare routière de Dolisie', -4.2000, 12.6700, '{autocar,taxi}', true, false, 'bus_station'),
 ('00000000-0000-0000-0000-00000000b001', 'GRS', 'Gare routière de Ouesso', 1.6170, 16.0480, '{autocar,taxi,bus}', true, false, 'bus_station')
on conflict (city_id, code) do update set name = excluded.name, lat = excluded.lat, lng = excluded.lng, modes = excluded.modes, kind = excluded.kind;
insert into fare_policies (city_id, mode, fare_type, base_amount, per_km, per_minute, min_amount, transfer_window_min)
select c::uuid, 'taxi', 'distance', 500, 150, 20, 1000, 0 from (values
 ('00000000-0000-0000-0000-00000000b004'), ('00000000-0000-0000-0000-00000000b005'), ('00000000-0000-0000-0000-00000000b006')) v(c)
where not exists (select 1 from fare_policies f where f.city_id = v.c::uuid and f.mode = 'taxi' and f.company_id is null);
insert into company_cities
select co::uuid, ci::uuid from (values
 ('00000000-0000-0000-0000-00000000a0d2', '00000000-0000-0000-0000-00000000b004'), ('00000000-0000-0000-0000-00000000a0d2', '00000000-0000-0000-0000-00000000b005'),
 ('00000000-0000-0000-0000-00000000a0d2', '00000000-0000-0000-0000-00000000b001'), ('00000000-0000-0000-0000-00000000a0d3', '00000000-0000-0000-0000-00000000b006'),
 ('00000000-0000-0000-0000-00000000a0d3', '00000000-0000-0000-0000-00000000b004')) v(co, ci)
on conflict do nothing;

insert into intercity_routes (id, company_id, mode, name, origin_stop, dest_stop, distance_km, duration_min, checkin_min, seat_layout)
select v.id::uuid, v.co::uuid, 'autocar', v.name, o.id, d.id, v.km, v.mn, 30, v.lay
from (values
  ('00000000-0000-0000-0000-0000000e0011', '00000000-0000-0000-0000-00000000a0d2', 'Express Brazzaville → Oyo', '00000000-0000-0000-0000-00000000b002', 'GRB', '00000000-0000-0000-0000-00000000b004', 'GRO', 410, 360, '2+2'),
  ('00000000-0000-0000-0000-0000000e0012', '00000000-0000-0000-0000-00000000a0d2', 'Express Oyo → Brazzaville', '00000000-0000-0000-0000-00000000b004', 'GRO', '00000000-0000-0000-0000-00000000b002', 'GRB', 410, 360, '2+2'),
  ('00000000-0000-0000-0000-0000000e0013', '00000000-0000-0000-0000-00000000a0d2', 'Express Brazzaville → Owando', '00000000-0000-0000-0000-00000000b002', 'GRB', '00000000-0000-0000-0000-00000000b005', 'GRW', 540, 480, '2+2'),
  ('00000000-0000-0000-0000-0000000e0014', '00000000-0000-0000-0000-00000000a0d2', 'Express Owando → Brazzaville', '00000000-0000-0000-0000-00000000b005', 'GRW', '00000000-0000-0000-0000-00000000b002', 'GRB', 540, 480, '2+2'),
  ('00000000-0000-0000-0000-0000000e0015', '00000000-0000-0000-0000-00000000a0d2', 'Express Brazzaville → Ouesso', '00000000-0000-0000-0000-00000000b002', 'GRB', '00000000-0000-0000-0000-00000000b001', 'GRS', 860, 780, '2+2'),
  ('00000000-0000-0000-0000-0000000e0016', '00000000-0000-0000-0000-00000000a0d2', 'Express Ouesso → Brazzaville', '00000000-0000-0000-0000-00000000b001', 'GRS', '00000000-0000-0000-0000-00000000b002', 'GRB', 860, 780, '2+2'),
  ('00000000-0000-0000-0000-0000000e0017', '00000000-0000-0000-0000-00000000a0d3', 'Trans-Congo Brazzaville → Dolisie', '00000000-0000-0000-0000-00000000b002', 'GRB', '00000000-0000-0000-0000-00000000b006', 'GRD', 380, 360, '2+3'),
  ('00000000-0000-0000-0000-0000000e0018', '00000000-0000-0000-0000-00000000a0d3', 'Trans-Congo Dolisie → Brazzaville', '00000000-0000-0000-0000-00000000b006', 'GRD', '00000000-0000-0000-0000-00000000b002', 'GRB', 380, 360, '2+3'),
  ('00000000-0000-0000-0000-0000000e0019', '00000000-0000-0000-0000-00000000a0d3', 'Trans-Congo Pointe-Noire → Dolisie', '00000000-0000-0000-0000-00000000b003', 'GRP', '00000000-0000-0000-0000-00000000b006', 'GRD', 160, 150, '2+3'),
  ('00000000-0000-0000-0000-0000000e0020', '00000000-0000-0000-0000-00000000a0d3', 'Trans-Congo Dolisie → Pointe-Noire', '00000000-0000-0000-0000-00000000b006', 'GRD', '00000000-0000-0000-0000-00000000b003', 'GRP', 160, 150, '2+3'),
  ('00000000-0000-0000-0000-0000000e0021', '00000000-0000-0000-0000-00000000a0d3', 'Trans-Congo Brazzaville → Oyo', '00000000-0000-0000-0000-00000000b002', 'GRB', '00000000-0000-0000-0000-00000000b004', 'GRO', 410, 390, '2+3'),
  ('00000000-0000-0000-0000-0000000e0022', '00000000-0000-0000-0000-00000000a0d3', 'Trans-Congo Oyo → Brazzaville', '00000000-0000-0000-0000-00000000b004', 'GRO', '00000000-0000-0000-0000-00000000b002', 'GRB', 410, 390, '2+3')
) v(id, co, name, oc, o, dc, d, km, mn, lay)
join stops o on o.code = v.o and o.city_id = v.oc::uuid join stops d on d.code = v.d and d.city_id = v.dc::uuid
on conflict (id) do nothing;

insert into trip_classes (route_id, code, name, price, seats, baggage_included_kg, sort)
select r::uuid, c, n, p, s, b, o from (values
  ('00000000-0000-0000-0000-0000000e0011', 'S', 'Standard', 8000, 49, 20, 1), ('00000000-0000-0000-0000-0000000e0011', 'V', 'VIP', 12000, 30, 30, 2),
  ('00000000-0000-0000-0000-0000000e0012', 'S', 'Standard', 8000, 49, 20, 1), ('00000000-0000-0000-0000-0000000e0012', 'V', 'VIP', 12000, 30, 30, 2),
  ('00000000-0000-0000-0000-0000000e0013', 'S', 'Standard', 10000, 49, 20, 1), ('00000000-0000-0000-0000-0000000e0013', 'V', 'VIP', 15000, 30, 30, 2),
  ('00000000-0000-0000-0000-0000000e0014', 'S', 'Standard', 10000, 49, 20, 1), ('00000000-0000-0000-0000-0000000e0014', 'V', 'VIP', 15000, 30, 30, 2),
  ('00000000-0000-0000-0000-0000000e0015', 'S', 'Standard', 15000, 49, 20, 1), ('00000000-0000-0000-0000-0000000e0015', 'V', 'VIP', 22000, 30, 30, 2),
  ('00000000-0000-0000-0000-0000000e0016', 'S', 'Standard', 15000, 49, 20, 1), ('00000000-0000-0000-0000-0000000e0016', 'V', 'VIP', 22000, 30, 30, 2),
  ('00000000-0000-0000-0000-0000000e0017', 'S', 'Standard', 7000, 60, 20, 1), ('00000000-0000-0000-0000-0000000e0018', 'S', 'Standard', 7000, 60, 20, 1),
  ('00000000-0000-0000-0000-0000000e0019', 'S', 'Standard', 4000, 60, 20, 1), ('00000000-0000-0000-0000-0000000e0020', 'S', 'Standard', 4000, 60, 20, 1),
  ('00000000-0000-0000-0000-0000000e0021', 'S', 'Standard', 7000, 60, 20, 1), ('00000000-0000-0000-0000-0000000e0022', 'S', 'Standard', 7000, 60, 20, 1)
) v(r, c, n, p, s, b, o)
on conflict (route_id, code) do nothing;

select generate_trips(id, current_date, 30, case when name like 'Express%' then '{06:00,13:00}'::text[] else '{06:30}'::text[] end)
from intercity_routes where id::text between '00000000-0000-0000-0000-0000000e0011' and '00000000-0000-0000-0000-0000000e0022'
  and not exists (select 1 from trips t where t.route_id = intercity_routes.id);
