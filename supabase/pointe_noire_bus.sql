-- =====================================================================
-- Pointe-Noire · réseau de bus de référence (6 lignes) avec les quartiers récents
-- (Vindoulou, Mpaka, Siafoumou, Côte Matève, Patra, Songolo, Tchimbamba, Mengo).
-- Positions APPROXIMATIVES à relever ; distances = vol d'oiseau × 1,3 ; 18 km/h.
-- =====================================================================
update cities set status = 'active', launch_modes = '{bus,taxi,train,autocar}',
  launch_note = 'Ville ouverte : 6 lignes de bus, taxi, train et autocars' where id = '00000000-0000-0000-0000-00000000b003';
insert into stops (city_id, code, name, lat, lng, modes, is_hub, has_kiosk, kind) values
 ('00000000-0000-0000-0000-00000000b003', 'GPN', 'Gare de Pointe-Noire', -4.7783, 11.8653, '{bus,taxi}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b003', 'GRP', 'Gare routière de Pointe-Noire', -4.7864, 11.8702, '{bus,taxi}', true, false, 'bus_station'),
 ('00000000-0000-0000-0000-00000000b003', 'GMA', 'Grand marché de Pointe-Noire', -4.7925, 11.8598, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b003', 'APN', 'Aéroport Agostinho-Neto', -4.8161, 11.8866, '{bus,taxi}', true, false, 'airport'),
 ('00000000-0000-0000-0000-00000000b003', 'PAP', 'Port autonome de Pointe-Noire', -4.786, 11.839, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b003', 'HDV', 'Hôtel de ville · centre-ville', -4.788, 11.849, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b003', 'LUM', 'Rond-point Lumumba', -4.785, 11.856, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b003', 'CSV', 'Côte Sauvage', -4.761, 11.838, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b003', 'KAS', 'Rond-point Kassaï', -4.783, 11.874, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b003', 'ADS', 'Hôpital Adolphe-Sicé', -4.78, 11.87, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b003', 'TIE', 'Marché de Tié-Tié', -4.772, 11.888, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b003', 'FTT', 'Fond Tié-Tié', -4.765, 11.881, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b003', 'SON', 'Songolo', -4.756, 11.866, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b003', 'LOA', 'Marché de Loandjili', -4.752, 11.895, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b003', 'HLO', 'Hôpital général de Loandjili', -4.749, 11.886, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b003', 'PAT', 'Patra', -4.74, 11.899, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b003', 'VIN', 'Vindoulou · terminus nord', -4.73, 11.928, '{bus,taxi}', true, false, 'bus_station'),
 ('00000000-0000-0000-0000-00000000b003', 'MEN', 'Mengo · sortie RN1', -4.712, 11.955, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b003', 'MPA', 'Mpaka', -4.77, 11.908, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b003', 'MGO', 'Mongo-Mpoukou', -4.782, 11.918, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b003', 'SIA', 'Siafoumou', -4.765, 11.933, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b003', 'TCH', 'Tchimbamba', -4.81, 11.88, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b003', 'NGY', 'Ngoyo · terminus sud', -4.823, 11.865, '{bus,taxi}', true, false, 'bus_station'),
 ('00000000-0000-0000-0000-00000000b003', 'DJE', 'Djeno · zone pétrolière', -4.895, 11.895, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b003', 'CMV', 'Côte Matève', -4.715, 11.848, '{bus,taxi}', true, false, 'poi')
on conflict (city_id, code) do update set name = excluded.name, lat = excluded.lat, lng = excluded.lng, is_hub = excluded.is_hub,
  modes = (select array_agg(distinct m) from unnest(stops.modes || excluded.modes) m);
delete from line_template_stops where template_id in (select id from line_templates where city_id = '00000000-0000-0000-0000-00000000b003');
with t(id, code, name, color, pk, op, fl, src, stops) as (values
 ('00000000-0000-0000-0000-0000000c3000'::uuid, 'P1', 'Gare de Pointe-Noire – Vindoulou (par Tié-Tié, Loandjili, Patra)', '#3f9446', 8, 15, 15, 'Réseau Pointe-Noire · 15.1 km · ≈55 min · positions à confirmer', array['GPN:0:0','ADS:0.72:3','KAS:1.44:6','TIE:4.01:15','LOA:7.07:26','HLO:8.44:31','PAT:10.72:39','VIN:15.14:55']),
 ('00000000-0000-0000-0000-0000000c3001'::uuid, 'P2', 'Port autonome – Siafoumou (par le centre-ville, le Grand marché, Mongo-Mpoukou)', '#c2571a', 10, 20, 14, 'Réseau Pointe-Noire · 17.0 km · ≈61 min · positions à confirmer', array['PAP:0:0','HDV:1.47:5','LUM:2.57:10','GMA:3.78:14','KAS:6.25:23','MPA:11.49:41','MGO:13.75:49','SIA:17.02:61']),
 ('00000000-0000-0000-0000-0000000c3002'::uuid, 'P3', 'Côte Sauvage – Ngoyo (par Lumumba, la gare, l’aéroport, Tchimbamba)', '#2f7fc1', 10, 20, 13, 'Réseau Pointe-Noire · 16.4 km · ≈58 min · positions à confirmer', array['CSV:0:0','LUM:4.33:15','GPN:5.98:21','GRP:7.35:26','APN:12.25:43','TCH:13.55:48','NGY:16.41:58']),
 ('00000000-0000-0000-0000-0000000c3003'::uuid, 'P4', 'Côte Matève – Gare routière (par Songolo, Fond Tié-Tié, Tié-Tié)', '#8a5cc7', 12, 20, 9, 'Réseau Pointe-Noire · 13.7 km · ≈49 min · positions à confirmer', array['CMV:0:0','SON:6.47:22','FTT:8.99:31','TIE:10.42:37','KAS:12.99:46','GRP:13.72:49']),
 ('00000000-0000-0000-0000-0000000c3004'::uuid, 'P5', 'Rocade est : Ngoyo – Mengo (par Tchimbamba, Mongo-Mpoukou, Siafoumou, Vindoulou)', '#d4a017', 12, 25, 14, 'Réseau Pointe-Noire · 22.7 km · ≈79 min · positions à confirmer', array['NGY:0:0','TCH:2.86:10','MGO:9.67:33','SIA:12.94:45','VIN:18.05:63','MEN:22.73:79']),
 ('00000000-0000-0000-0000-0000000c3005'::uuid, 'P6', 'Grand marché – Djeno (zone pétrolière, par la gare routière, l’aéroport et Ngoyo)', '#16a085', 20, 40, 8, 'Réseau Pointe-Noire · 21.2 km · ≈73 min · positions à confirmer', array['GMA:0:0','GRP:1.74:6','APN:6.64:23','NGY:9.91:35','DJE:21.18:73'])
), up as (
 insert into line_templates (id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min, first_departure, last_departure, fleet_needed, source)
 select id, '00000000-0000-0000-0000-00000000b003', code, name, 'bus', color, pk, op, '05:00', '22:00', fl, src from t
 on conflict (city_id, code) do update set name = excluded.name, color = excluded.color, headway_peak_min = excluded.headway_peak_min, headway_offpeak_min = excluded.headway_offpeak_min, fleet_needed = excluded.fleet_needed, source = excluded.source
 returning id, code
)
insert into line_template_stops (template_id, seq, stop_id, km, minutes)
select up.id, x.ord - 1, s.id, split_part(x.v, ':', 2)::numeric, split_part(x.v, ':', 3)::int
from t join up on up.code = t.code
cross join lateral unnest(t.stops) with ordinality x(v, ord)
join stops s on s.city_id = '00000000-0000-0000-0000-00000000b003' and s.code = split_part(x.v, ':', 1);
select apply_line_templates(cc.company_id, cc.city_id) from company_cities cc join companies co on co.id = cc.company_id
where cc.city_id = '00000000-0000-0000-0000-00000000b003' and (cardinality(co.modes) = 0 or 'bus' = any (co.modes));
select resync_lines_from_templates('00000000-0000-0000-0000-00000000b003');
