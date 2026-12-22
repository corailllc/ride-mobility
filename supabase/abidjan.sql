-- =====================================================================
-- Côte d'Ivoire · Abidjan : compte « Corail Mobility CI »
-- Bus SOTRA (8 lignes), bateaux-bus lagunaires (4 lignes), métro ligne 1 (20 stations), taxi.
-- Positions APPROXIMATIVES, itinéraires SOTRA et tarifs = HYPOTHÈSES à valider.
-- Métro : ligne en construction (mise en service prévue fin 2028) : chargée pour les tests.
-- Lagune : lignes SOTRA suspendues après l'incendie du 30/12/2025 (bus 501/502 de substitution).
-- =====================================================================
insert into countries (id, iso_code, name, currency_code, timezone, phone_prefix, vat_rate) values
 ('00000000-0000-0000-0000-0000000000ce', 'CI', 'Côte d’Ivoire', 'XOF', 'Africa/Abidjan', '+225', 18)
on conflict (iso_code) do nothing;
insert into cities (id, country_id, name, lat, lng, status, launch_modes, launch_note) values
 ('00000000-0000-0000-0000-00000000b0a1', '00000000-0000-0000-0000-0000000000ce', 'Abidjan', 5.3364, -4.0267, 'active', '{bus,taxi,navette,metro}',
  'Bus SOTRA, bateaux-bus lagunaires, métro ligne 1 (simulation) et taxi · paiement Corail Pay')
on conflict (country_id, name) do update set status = 'active', launch_modes = excluded.launch_modes, launch_note = excluded.launch_note;
insert into stops (city_id, code, name, lat, lng, modes, is_hub, has_kiosk, kind) values
 ('00000000-0000-0000-0000-00000000b0a1', 'M01', 'Anyama Centre', 5.494, -4.052, '{metro,bus,taxi}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0a1', 'M02', 'Anyama Sud', 5.475, -4.045, '{metro,taxi}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0a1', 'M03', 'Abobo Nord', 5.45, -4.033, '{metro,taxi}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0a1', 'M04', 'Abobo Intermédiaire', 5.436, -4.025, '{metro,taxi}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0a1', 'M05', 'Abobo Centre', 5.422, -4.019, '{metro,bus,taxi}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0a1', 'M06', 'Abobo Banco', 5.405, -4.023, '{metro,bus,taxi}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0a1', 'M07', 'Abobo Université', 5.39, -4.027, '{metro,taxi}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0a1', 'M08', 'Gare Internationale', 5.378, -4.03, '{metro,taxi}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0a1', 'M09', 'Adjamé Agban', 5.366, -4.03, '{metro,taxi}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0a1', 'M10', 'Adjamé Délégation', 5.352, -4.025, '{metro,bus,taxi}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0a1', 'M11', 'Plateau Centre', 5.333, -4.024, '{metro,bus,taxi}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0a1', 'M12', 'Plateau Lagune', 5.32, -4.021, '{metro,taxi}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0a1', 'M13', 'Treichville', 5.304, -4.013, '{metro,taxi}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0a1', 'M14', 'Treichville Hôpital', 5.296, -4.005, '{metro,bus,taxi}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0a1', 'M15', 'Marcory Canal', 5.293, -3.995, '{metro,taxi}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0a1', 'M16', 'Marcory Centre', 5.289, -3.984, '{metro,taxi}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0a1', 'M17', 'VGE', 5.285, -3.972, '{metro,taxi}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0a1', 'M18', 'Akwaba', 5.27, -3.962, '{metro,taxi}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0a1', 'M19', 'Port-Bouët', 5.258, -3.952, '{metro,bus,taxi}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0a1', 'M20', 'Aérocité · aéroport FHB', 5.256, -3.933, '{metro,bus,taxi}', true, false, 'airport'),
 ('00000000-0000-0000-0000-00000000b0a1', 'ADJ', 'Adjamé · gare Nord SOTRA', 5.3545, -4.022, '{bus,taxi}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0a1', 'ADL', 'Adjamé Liberté · gare 220 Logements', 5.361, -4.015, '{bus,taxi}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0a1', 'PCA', 'Plateau · Cité administrative', 5.327, -4.019, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b0a1', 'PGS', 'Plateau · gare Sud SOTRA', 5.315, -4.0225, '{bus,taxi}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0a1', 'TRB', 'Treichville · gare de Bassam', 5.301, -4.009, '{bus,taxi}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0a1', 'TMT', 'Treichville · MTV', 5.2985, -4.016, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b0a1', 'CHT', 'CHU de Treichville', 5.2965, -4.0065, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b0a1', 'MZ4', 'Marcory · Zone 4', 5.2905, -3.989, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b0a1', 'KGC', 'Koumassi · Grand Carrefour', 5.296, -3.956, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b0a1', 'PBP', 'Port-Bouët · Phare', 5.249, -3.961, '{bus,taxi}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0a1', 'ATB', 'Attécoubé · Banco', 5.342, -4.042, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b0a1', 'YSP', 'Yopougon · Siporex', 5.343, -4.07, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b0a1', 'CHY', 'CHU de Yopougon', 5.3385, -4.087, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b0a1', 'YLA', 'Yopougon · Lavage (Saint-André)', 5.346, -4.078, '{bus,taxi}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0a1', 'YMK', 'Yopougon · terminus Mosquée Koweït', 5.356, -4.092, '{bus,taxi}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0a1', 'ABN', 'Abobo · Banco (route)', 5.405, -4.028, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b0a1', 'ABG', 'Abobo · gare SOTRA (mairie)', 5.423, -4.016, '{bus,taxi}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0a1', 'ABS', 'Abobo · Sogefiha', 5.415, -4.004, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b0a1', 'CSJ', 'Cocody · Saint-Jean', 5.337, -3.999, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b0a1', 'CHC', 'CHU de Cocody', 5.3455, -3.9935, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b0a1', 'UFH', 'Université Félix-Houphouët-Boigny', 5.348, -3.987, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b0a1', 'RI2', 'Riviera 2', 5.3555, -3.965, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b0a1', 'RI3', 'Riviera 3', 5.361, -3.945, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b0a1', 'RPA', 'Riviera Palmeraie', 5.371, -3.93, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b0a1', 'BGV', 'Bingerville · centre', 5.356, -3.893, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b0a1', 'GPL', 'Gare lagunaire du Plateau', 5.3175, -4.0185, '{navette,taxi}', true, false, 'port'),
 ('00000000-0000-0000-0000-00000000b0a1', 'GTR', 'Gare lagunaire de Treichville', 5.307, -4.0175, '{navette,taxi}', true, false, 'port'),
 ('00000000-0000-0000-0000-00000000b0a1', 'GAD', 'Gare lagunaire d’Abobo-Doumé', 5.318, -4.045, '{navette,taxi}', true, false, 'port'),
 ('00000000-0000-0000-0000-00000000b0a1', 'GBH', 'Gare lagunaire de Blockhaus (Cocody)', 5.3235, -3.9995, '{navette,taxi}', true, false, 'port'),
 ('00000000-0000-0000-0000-00000000b0a1', 'GAZ', 'Embarcadère de Yopougon Azito', 5.315, -4.08, '{navette,taxi}', false, false, 'port'),
 ('00000000-0000-0000-0000-00000000b0a1', 'GAB', 'Embarcadère d’Abatta (Bingerville)', 5.334, -3.912, '{navette,taxi}', false, false, 'port')
on conflict (city_id, code) do update set name = excluded.name, lat = excluded.lat, lng = excluded.lng, modes = excluded.modes, is_hub = excluded.is_hub, kind = excluded.kind;
insert into line_templates (id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min, first_departure, last_departure, fleet_needed, source) values
 ('00000000-0000-0000-0000-0000000c1000', '00000000-0000-0000-0000-00000000b0a1', '11', 'Adjamé gare Nord – Koumassi Grand Carrefour (par Plateau, Treichville, Marcory)', 'bus', '#e07b00', 8, 15, '05:00', '22:00', 17, 'SOTRA · 16.2 km · ≈61 min')
on conflict (city_id, code) do update set name = excluded.name, mode = excluded.mode, color = excluded.color, headway_peak_min = excluded.headway_peak_min, headway_offpeak_min = excluded.headway_offpeak_min, first_departure = excluded.first_departure, last_departure = excluded.last_departure, fleet_needed = excluded.fleet_needed, source = excluded.source;
delete from line_template_stops where template_id = (select id from line_templates where city_id = '00000000-0000-0000-0000-00000000b0a1' and code = '11');
insert into line_template_stops (template_id, seq, stop_id, km, minutes)
select t.id, v.seq, s.id, v.km, v.mn from (values
  (0, 'ADJ', 0.00, 0),
  (1, 'PCA', 3.84, 14),
  (2, 'PGS', 5.58, 21),
  (3, 'TRB', 8.28, 31),
  (4, 'CHT', 8.99, 34),
  (5, 'MZ4', 11.56, 44),
  (6, 'KGC', 16.19, 61)) v(seq, code, km, mn)
join stops s on s.code = v.code and s.city_id = '00000000-0000-0000-0000-00000000b0a1'
join line_templates t on t.city_id = '00000000-0000-0000-0000-00000000b0a1' and t.code = '11';
insert into line_templates (id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min, first_departure, last_departure, fleet_needed, source) values
 ('00000000-0000-0000-0000-0000000c1001', '00000000-0000-0000-0000-00000000b0a1', '21', 'Adjamé gare Nord – Yopougon Lavage (par Attécoubé, Siporex)', 'bus', '#2f8f4e', 6, 12, '05:00', '22:30', 16, 'SOTRA · 11.2 km · ≈42 min')
on conflict (city_id, code) do update set name = excluded.name, mode = excluded.mode, color = excluded.color, headway_peak_min = excluded.headway_peak_min, headway_offpeak_min = excluded.headway_offpeak_min, first_departure = excluded.first_departure, last_departure = excluded.last_departure, fleet_needed = excluded.fleet_needed, source = excluded.source;
delete from line_template_stops where template_id = (select id from line_templates where city_id = '00000000-0000-0000-0000-00000000b0a1' and code = '21');
insert into line_template_stops (template_id, seq, stop_id, km, minutes)
select t.id, v.seq, s.id, v.km, v.mn from (values
  (0, 'ADJ', 0.00, 0),
  (1, 'ATB', 3.27, 12),
  (2, 'YSP', 7.15, 26),
  (3, 'CHY', 9.58, 36),
  (4, 'YLA', 11.20, 42)) v(seq, code, km, mn)
join stops s on s.code = v.code and s.city_id = '00000000-0000-0000-0000-00000000b0a1'
join line_templates t on t.city_id = '00000000-0000-0000-0000-00000000b0a1' and t.code = '21';
insert into line_templates (id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min, first_departure, last_departure, fleet_needed, source) values
 ('00000000-0000-0000-0000-0000000c1002', '00000000-0000-0000-0000-00000000b0a1', '25', 'Adjamé gare Nord – Abobo gare SOTRA', 'bus', '#7b4fa0', 8, 15, '05:00', '22:00', 12, 'SOTRA · 10.7 km · ≈40 min')
on conflict (city_id, code) do update set name = excluded.name, mode = excluded.mode, color = excluded.color, headway_peak_min = excluded.headway_peak_min, headway_offpeak_min = excluded.headway_offpeak_min, first_departure = excluded.first_departure, last_departure = excluded.last_departure, fleet_needed = excluded.fleet_needed, source = excluded.source;
delete from line_template_stops where template_id = (select id from line_templates where city_id = '00000000-0000-0000-0000-00000000b0a1' and code = '25');
insert into line_template_stops (template_id, seq, stop_id, km, minutes)
select t.id, v.seq, s.id, v.km, v.mn from (values
  (0, 'ADJ', 0.00, 0),
  (1, 'ADL', 1.32, 5),
  (2, 'ABN', 7.70, 28),
  (3, 'ABG', 10.70, 40)) v(seq, code, km, mn)
join stops s on s.code = v.code and s.city_id = '00000000-0000-0000-0000-00000000b0a1'
join line_templates t on t.city_id = '00000000-0000-0000-0000-00000000b0a1' and t.code = '25';
insert into line_templates (id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min, first_departure, last_departure, fleet_needed, source) values
 ('00000000-0000-0000-0000-0000000c1003', '00000000-0000-0000-0000-00000000b0a1', '67', 'Treichville gare de Bassam – Aéroport (par Marcory, Koumassi, Port-Bouët)', 'bus', '#0f7ea8', 12, 20, '05:30', '21:30', 13, 'SOTRA · 18.5 km · ≈68 min')
on conflict (city_id, code) do update set name = excluded.name, mode = excluded.mode, color = excluded.color, headway_peak_min = excluded.headway_peak_min, headway_offpeak_min = excluded.headway_offpeak_min, first_departure = excluded.first_departure, last_departure = excluded.last_departure, fleet_needed = excluded.fleet_needed, source = excluded.source;
delete from line_template_stops where template_id = (select id from line_templates where city_id = '00000000-0000-0000-0000-00000000b0a1' and code = '67');
insert into line_template_stops (template_id, seq, stop_id, km, minutes)
select t.id, v.seq, s.id, v.km, v.mn from (values
  (0, 'TRB', 0.00, 0),
  (1, 'CHT', 0.71, 3),
  (2, 'MZ4', 3.28, 13),
  (3, 'KGC', 7.91, 30),
  (4, 'PBP', 14.48, 53),
  (5, 'M20', 18.47, 68)) v(seq, code, km, mn)
join stops s on s.code = v.code and s.city_id = '00000000-0000-0000-0000-00000000b0a1'
join line_templates t on t.city_id = '00000000-0000-0000-0000-00000000b0a1' and t.code = '67';
insert into line_templates (id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min, first_departure, last_departure, fleet_needed, source) values
 ('00000000-0000-0000-0000-0000000c1004', '00000000-0000-0000-0000-00000000b0a1', '81', 'Plateau gare Sud – Bingerville (par Cocody, CHU, Riviera)', 'bus', '#c0392b', 10, 20, '05:30', '21:30', 18, 'SOTRA · 21.3 km · ≈80 min')
on conflict (city_id, code) do update set name = excluded.name, mode = excluded.mode, color = excluded.color, headway_peak_min = excluded.headway_peak_min, headway_offpeak_min = excluded.headway_offpeak_min, first_departure = excluded.first_departure, last_departure = excluded.last_departure, fleet_needed = excluded.fleet_needed, source = excluded.source;
delete from line_template_stops where template_id = (select id from line_templates where city_id = '00000000-0000-0000-0000-00000000b0a1' and code = '81');
insert into line_template_stops (template_id, seq, stop_id, km, minutes)
select t.id, v.seq, s.id, v.km, v.mn from (values
  (0, 'PGS', 0.00, 0),
  (1, 'PCA', 1.74, 7),
  (2, 'CSJ', 4.83, 18),
  (3, 'CHC', 6.24, 24),
  (4, 'UFH', 7.20, 28),
  (5, 'RI2', 10.42, 40),
  (6, 'RI3', 13.29, 51),
  (7, 'RPA', 15.79, 60),
  (8, 'BGV', 21.32, 80)) v(seq, code, km, mn)
join stops s on s.code = v.code and s.city_id = '00000000-0000-0000-0000-00000000b0a1'
join line_templates t on t.city_id = '00000000-0000-0000-0000-00000000b0a1' and t.code = '81';
insert into line_templates (id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min, first_departure, last_departure, fleet_needed, source) values
 ('00000000-0000-0000-0000-0000000c1005', '00000000-0000-0000-0000-00000000b0a1', '206', 'Yopougon Lavage – Plateau gare Sud', 'bus', '#8a6d1f', 10, 20, '05:30', '21:00', 9, 'SOTRA · 10.6 km · ≈40 min')
on conflict (city_id, code) do update set name = excluded.name, mode = excluded.mode, color = excluded.color, headway_peak_min = excluded.headway_peak_min, headway_offpeak_min = excluded.headway_offpeak_min, first_departure = excluded.first_departure, last_departure = excluded.last_departure, fleet_needed = excluded.fleet_needed, source = excluded.source;
delete from line_template_stops where template_id = (select id from line_templates where city_id = '00000000-0000-0000-0000-00000000b0a1' and code = '206');
insert into line_template_stops (template_id, seq, stop_id, km, minutes)
select t.id, v.seq, s.id, v.km, v.mn from (values
  (0, 'YLA', 0.00, 0),
  (1, 'YSP', 1.18, 5),
  (2, 'ATB', 5.06, 19),
  (3, 'PCA', 8.87, 33),
  (4, 'PGS', 10.60, 40)) v(seq, code, km, mn)
join stops s on s.code = v.code and s.city_id = '00000000-0000-0000-0000-00000000b0a1'
join line_templates t on t.city_id = '00000000-0000-0000-0000-00000000b0a1' and t.code = '206';
insert into line_templates (id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min, first_departure, last_departure, fleet_needed, source) values
 ('00000000-0000-0000-0000-0000000c1006', '00000000-0000-0000-0000-00000000b0a1', '501', 'Yopougon Mosquée Koweït – Treichville MTV (par l’autoroute du Nord, Plateau)', 'bus', '#d35400', 10, 20, '05:30', '21:30', 13, 'SOTRA · ligne de substitution lagunaire · 15.2 km · ≈57 min')
on conflict (city_id, code) do update set name = excluded.name, mode = excluded.mode, color = excluded.color, headway_peak_min = excluded.headway_peak_min, headway_offpeak_min = excluded.headway_offpeak_min, first_departure = excluded.first_departure, last_departure = excluded.last_departure, fleet_needed = excluded.fleet_needed, source = excluded.source;
delete from line_template_stops where template_id = (select id from line_templates where city_id = '00000000-0000-0000-0000-00000000b0a1' and code = '501');
insert into line_template_stops (template_id, seq, stop_id, km, minutes)
select t.id, v.seq, s.id, v.km, v.mn from (values
  (0, 'YMK', 0.00, 0),
  (1, 'YLA', 2.38, 9),
  (2, 'YSP', 3.57, 14),
  (3, 'PCA', 10.97, 41),
  (4, 'PGS', 12.70, 47),
  (5, 'TMT', 15.17, 57)) v(seq, code, km, mn)
join stops s on s.code = v.code and s.city_id = '00000000-0000-0000-0000-00000000b0a1'
join line_templates t on t.city_id = '00000000-0000-0000-0000-00000000b0a1' and t.code = '501';
insert into line_templates (id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min, first_departure, last_departure, fleet_needed, source) values
 ('00000000-0000-0000-0000-0000000c1007', '00000000-0000-0000-0000-00000000b0a1', '726', 'Abobo Sogefiha – Plateau gare Sud (par Adjamé)', 'bus', '#16a085', 10, 20, '05:00', '21:30', 15, 'SOTRA · 18.3 km · ≈68 min')
on conflict (city_id, code) do update set name = excluded.name, mode = excluded.mode, color = excluded.color, headway_peak_min = excluded.headway_peak_min, headway_offpeak_min = excluded.headway_offpeak_min, first_departure = excluded.first_departure, last_departure = excluded.last_departure, fleet_needed = excluded.fleet_needed, source = excluded.source;
delete from line_template_stops where template_id = (select id from line_templates where city_id = '00000000-0000-0000-0000-00000000b0a1' and code = '726');
insert into line_template_stops (template_id, seq, stop_id, km, minutes)
select t.id, v.seq, s.id, v.km, v.mn from (values
  (0, 'ABS', 0.00, 0),
  (1, 'ABG', 2.00, 8),
  (2, 'ABN', 5.00, 19),
  (3, 'ADL', 11.38, 42),
  (4, 'ADJ', 12.70, 47),
  (5, 'PCA', 16.55, 61),
  (6, 'PGS', 18.28, 68)) v(seq, code, km, mn)
join stops s on s.code = v.code and s.city_id = '00000000-0000-0000-0000-00000000b0a1'
join line_templates t on t.city_id = '00000000-0000-0000-0000-00000000b0a1' and t.code = '726';
insert into line_templates (id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min, first_departure, last_departure, fleet_needed, source) values
 ('00000000-0000-0000-0000-0000000c1008', '00000000-0000-0000-0000-00000000b0a1', 'L1', 'Bateau-bus Abobo-Doumé – Plateau – Treichville', 'navette', '#1f6fb2', 15, 30, '06:00', '20:00', 4, 'SOTRA lagunaire · 4.7 km · ≈19 min')
on conflict (city_id, code) do update set name = excluded.name, mode = excluded.mode, color = excluded.color, headway_peak_min = excluded.headway_peak_min, headway_offpeak_min = excluded.headway_offpeak_min, first_departure = excluded.first_departure, last_departure = excluded.last_departure, fleet_needed = excluded.fleet_needed, source = excluded.source;
delete from line_template_stops where template_id = (select id from line_templates where city_id = '00000000-0000-0000-0000-00000000b0a1' and code = 'L1');
insert into line_template_stops (template_id, seq, stop_id, km, minutes)
select t.id, v.seq, s.id, v.km, v.mn from (values
  (0, 'GAD', 0.00, 0),
  (1, 'GPL', 3.37, 12),
  (2, 'GTR', 4.72, 19)) v(seq, code, km, mn)
join stops s on s.code = v.code and s.city_id = '00000000-0000-0000-0000-00000000b0a1'
join line_templates t on t.city_id = '00000000-0000-0000-0000-00000000b0a1' and t.code = 'L1';
insert into line_templates (id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min, first_departure, last_departure, fleet_needed, source) values
 ('00000000-0000-0000-0000-0000000c1009', '00000000-0000-0000-0000-00000000b0a1', 'L2', 'Bateau-bus Blockhaus – Plateau – Treichville', 'navette', '#2980b9', 20, 40, '06:00', '20:00', 3, 'SOTRA lagunaire · 3.9 km · ≈17 min')
on conflict (city_id, code) do update set name = excluded.name, mode = excluded.mode, color = excluded.color, headway_peak_min = excluded.headway_peak_min, headway_offpeak_min = excluded.headway_offpeak_min, first_departure = excluded.first_departure, last_departure = excluded.last_departure, fleet_needed = excluded.fleet_needed, source = excluded.source;
delete from line_template_stops where template_id = (select id from line_templates where city_id = '00000000-0000-0000-0000-00000000b0a1' and code = 'L2');
insert into line_template_stops (template_id, seq, stop_id, km, minutes)
select t.id, v.seq, s.id, v.km, v.mn from (values
  (0, 'GBH', 0.00, 0),
  (1, 'GPL', 2.54, 10),
  (2, 'GTR', 3.89, 17)) v(seq, code, km, mn)
join stops s on s.code = v.code and s.city_id = '00000000-0000-0000-0000-00000000b0a1'
join line_templates t on t.city_id = '00000000-0000-0000-0000-00000000b0a1' and t.code = 'L2';
insert into line_templates (id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min, first_departure, last_departure, fleet_needed, source) values
 ('00000000-0000-0000-0000-0000000c1010', '00000000-0000-0000-0000-00000000b0a1', 'L3', 'Bateau-bus Yopougon Azito – Abobo-Doumé – Plateau', 'navette', '#3498db', 20, 40, '06:00', '19:30', 4, 'Transport lagunaire (opérateur à confirmer) · 7.8 km · ≈27 min')
on conflict (city_id, code) do update set name = excluded.name, mode = excluded.mode, color = excluded.color, headway_peak_min = excluded.headway_peak_min, headway_offpeak_min = excluded.headway_offpeak_min, first_departure = excluded.first_departure, last_departure = excluded.last_departure, fleet_needed = excluded.fleet_needed, source = excluded.source;
delete from line_template_stops where template_id = (select id from line_templates where city_id = '00000000-0000-0000-0000-00000000b0a1' and code = 'L3');
insert into line_template_stops (template_id, seq, stop_id, km, minutes)
select t.id, v.seq, s.id, v.km, v.mn from (values
  (0, 'GAZ', 0.00, 0),
  (1, 'GAD', 4.47, 15),
  (2, 'GPL', 7.85, 27)) v(seq, code, km, mn)
join stops s on s.code = v.code and s.city_id = '00000000-0000-0000-0000-00000000b0a1'
join line_templates t on t.city_id = '00000000-0000-0000-0000-00000000b0a1' and t.code = 'L3';
insert into line_templates (id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min, first_departure, last_departure, fleet_needed, source) values
 ('00000000-0000-0000-0000-0000000c1011', '00000000-0000-0000-0000-00000000b0a1', 'L4', 'Bateau-bus Abatta (Bingerville) – Blockhaus – Plateau', 'navette', '#5dade2', 30, 60, '06:00', '19:00', 4, 'Transport lagunaire (opérateur à confirmer) · 13.8 km · ≈44 min')
on conflict (city_id, code) do update set name = excluded.name, mode = excluded.mode, color = excluded.color, headway_peak_min = excluded.headway_peak_min, headway_offpeak_min = excluded.headway_offpeak_min, first_departure = excluded.first_departure, last_departure = excluded.last_departure, fleet_needed = excluded.fleet_needed, source = excluded.source;
delete from line_template_stops where template_id = (select id from line_templates where city_id = '00000000-0000-0000-0000-00000000b0a1' and code = 'L4');
insert into line_template_stops (template_id, seq, stop_id, km, minutes)
select t.id, v.seq, s.id, v.km, v.mn from (values
  (0, 'GAB', 0.00, 0),
  (1, 'GBH', 11.22, 34),
  (2, 'GPL', 13.76, 44)) v(seq, code, km, mn)
join stops s on s.code = v.code and s.city_id = '00000000-0000-0000-0000-00000000b0a1'
join line_templates t on t.city_id = '00000000-0000-0000-0000-00000000b0a1' and t.code = 'L4';
insert into line_templates (id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min, first_departure, last_departure, fleet_needed, source) values
 ('00000000-0000-0000-0000-0000000c1012', '00000000-0000-0000-0000-00000000b0a1', 'M1', 'Métro ligne 1 Anyama Centre – Aérocité (aéroport)', 'metro', '#c8102e', 4, 8, '05:00', '23:00', 31, 'Métro d’Abidjan · STAR · mise en service prévue 2028 (simulation) · 36.1 km · ≈56 min')
on conflict (city_id, code) do update set name = excluded.name, mode = excluded.mode, color = excluded.color, headway_peak_min = excluded.headway_peak_min, headway_offpeak_min = excluded.headway_offpeak_min, first_departure = excluded.first_departure, last_departure = excluded.last_departure, fleet_needed = excluded.fleet_needed, source = excluded.source;
delete from line_template_stops where template_id = (select id from line_templates where city_id = '00000000-0000-0000-0000-00000000b0a1' and code = 'M1');
insert into line_template_stops (template_id, seq, stop_id, km, minutes)
select t.id, v.seq, s.id, v.km, v.mn from (values
  (0, 'M01', 0.00, 0),
  (1, 'M02', 2.43, 4),
  (2, 'M03', 5.76, 8),
  (3, 'M04', 7.69, 11),
  (4, 'M05', 9.52, 14),
  (5, 'M06', 11.62, 18),
  (6, 'M07', 13.48, 20),
  (7, 'M08', 14.97, 23),
  (8, 'M09', 16.41, 25),
  (9, 'M10', 18.19, 28),
  (10, 'M11', 20.48, 32),
  (11, 'M12', 22.08, 34),
  (12, 'M13', 24.22, 37),
  (13, 'M14', 25.58, 40),
  (14, 'M15', 26.83, 42),
  (15, 'M16', 28.23, 44),
  (16, 'M17', 29.74, 47),
  (17, 'M18', 31.90, 50),
  (18, 'M19', 33.78, 53),
  (19, 'M20', 36.06, 56)) v(seq, code, km, mn)
join stops s on s.code = v.code and s.city_id = '00000000-0000-0000-0000-00000000b0a1'
join line_templates t on t.city_id = '00000000-0000-0000-0000-00000000b0a1' and t.code = 'M1';
insert into transfers (from_stop_id, to_stop_id, walk_minutes, note)
select a.id, b.id, w, n from (values
  ('M10','ADJ',5,'Métro Adjamé Délégation ↔ gare Nord SOTRA'),
  ('ADJ','M10',5,'Métro Adjamé Délégation ↔ gare Nord SOTRA'),
  ('M11','PCA',6,'Métro Plateau Centre ↔ Cité administrative'),
  ('PCA','M11',6,'Métro Plateau Centre ↔ Cité administrative'),
  ('M12','GPL',5,'Métro Plateau Lagune ↔ gare lagunaire du Plateau'),
  ('GPL','M12',5,'Métro Plateau Lagune ↔ gare lagunaire du Plateau'),
  ('M12','PGS',4,'Métro Plateau Lagune ↔ gare Sud SOTRA'),
  ('PGS','M12',4,'Métro Plateau Lagune ↔ gare Sud SOTRA'),
  ('GPL','PGS',5,'Gare lagunaire ↔ gare Sud SOTRA'),
  ('PGS','GPL',5,'Gare lagunaire ↔ gare Sud SOTRA'),
  ('M13','TRB',6,'Métro Treichville ↔ gare de Bassam'),
  ('TRB','M13',6,'Métro Treichville ↔ gare de Bassam'),
  ('M13','GTR',7,'Métro Treichville ↔ gare lagunaire'),
  ('GTR','M13',7,'Métro Treichville ↔ gare lagunaire'),
  ('GTR','TMT',5,'Gare lagunaire de Treichville ↔ MTV'),
  ('TMT','GTR',5,'Gare lagunaire de Treichville ↔ MTV'),
  ('M14','CHT',3,'Métro Treichville Hôpital ↔ CHU'),
  ('CHT','M14',3,'Métro Treichville Hôpital ↔ CHU'),
  ('M05','ABG',5,'Métro Abobo Centre ↔ gare SOTRA'),
  ('ABG','M05',5,'Métro Abobo Centre ↔ gare SOTRA'),
  ('M06','ABN',4,'Métro Abobo Banco ↔ arrêt bus'),
  ('ABN','M06',4,'Métro Abobo Banco ↔ arrêt bus'),
  ('GBH','CSJ',10,'Blockhaus ↔ Saint-Jean'),
  ('CSJ','GBH',10,'Blockhaus ↔ Saint-Jean'),
  ('GAD','ATB',12,'Abobo-Doumé ↔ Attécoubé'),
  ('ATB','GAD',12,'Abobo-Doumé ↔ Attécoubé')) v(f, t, w, n)
join stops a on a.code = v.f and a.city_id = '00000000-0000-0000-0000-00000000b0a1' join stops b on b.code = v.t and b.city_id = '00000000-0000-0000-0000-00000000b0a1'
on conflict (from_stop_id, to_stop_id) do nothing;
-- Tarifs de référence (HYPOTHÈSES) : bus SOTRA 500 F (ticket sans carte), bateau-bus 500 F, métro 500 F, taxi au compteur
delete from fare_policies where city_id = '00000000-0000-0000-0000-00000000b0a1' and company_id is null;
insert into fare_policies (city_id, mode, fare_type, base_amount, per_km, per_minute, min_amount, transfer_window_min) values
 ('00000000-0000-0000-0000-00000000b0a1', 'bus', 'flat', 500, 0, 0, 0, 90),
 ('00000000-0000-0000-0000-00000000b0a1', 'navette', 'flat', 500, 0, 0, 0, 0),
 ('00000000-0000-0000-0000-00000000b0a1', 'metro', 'flat', 500, 0, 0, 0, 0),
 ('00000000-0000-0000-0000-00000000b0a1', 'taxi', 'distance', 500, 300, 25, 1000, 0);
-- Compte Corail Mobility CI (remplace l'ancien nom Ride Mobility CI s'il existe)
update companies set name = 'Corail Mobility CI' where id = '00000000-0000-0000-0000-00000000a0e1';
insert into companies (id, country_id, name, contact_email, modes, call_prefix) values
 ('00000000-0000-0000-0000-00000000a0e1', '00000000-0000-0000-0000-0000000000ce', 'Corail Mobility CI', 'mobility-ci@corail-africa.com', '{bus,taxi,navette,metro}', 'CI')
on conflict (id) do update set name = excluded.name, modes = excluded.modes;
-- Démo : les paiements de test partent sur le compte Corail Pay CG 977 62 9385
insert into corail_pay_accounts (company_id, merchant_id, environment, enabled) values
 ('00000000-0000-0000-0000-00000000a0e1', 'CG 977 62 9385', 'sandbox', true)
on conflict (company_id) do update set merchant_id = excluded.merchant_id, enabled = true;
insert into company_cities values ('00000000-0000-0000-0000-00000000a0e1', '00000000-0000-0000-0000-00000000b0a1') on conflict do nothing;
select apply_line_templates('00000000-0000-0000-0000-00000000a0e1', '00000000-0000-0000-0000-00000000b0a1');
-- Flotte de test
insert into vehicles (company_id, city_id, mode, fleet_number, plate, model, capacity, status, last_lat, last_lng)
select '00000000-0000-0000-0000-00000000a0e1', '00000000-0000-0000-0000-00000000b0a1', v.mode::transport_mode, v.fn, v.pl, v.md, v.cap, 'in_service', v.la, v.lo from (values
  ('bus', 'CB-101', 'CI-1101-AB', 'Bus urbain 12 m', 90, 5.3300, -4.0200),
  ('bus', 'CB-102', 'CI-1102-AB', 'Bus urbain 12 m', 90, 5.3440, -4.0690),
  ('navette', 'CN-201', 'CI-L201', 'Bateau-bus 120 places', 120, 5.3160, -4.0300),
  ('metro', 'CM-301', 'STAR-01', 'Rame Alstom Metropolis 5 voitures', 1000, 5.3700, -4.0300),
  ('taxi', 'CT-401', 'CI-4401-AB', 'Taxi berline', 4, 5.3250, -4.0150),
  ('taxi', 'CT-402', 'CI-4402-AB', 'Taxi berline', 4, 5.3500, -3.9900)) v(mode, fn, pl, md, cap, la, lo)
where not exists (select 1 from vehicles x where x.plate = v.pl);
