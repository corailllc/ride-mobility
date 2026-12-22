-- Brazzaville · lignes 22, 23 (La Couronne) et 24. Positions APPROXIMATIVES, à relever sur le terrain.
insert into stops (city_id, code, name, lat, lng, modes, is_hub, has_kiosk, kind) values
 ('00000000-0000-0000-0000-00000000b002', 'HTA', 'Hôpital de Talangaï', -4.21, 15.298, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'EBI', 'Rond-point Ebina · mairie de Talangaï', -4.2225, 15.289, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'CHA', 'Chacona', -4.24, 15.293, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'SLO', 'Dépôt Slogan', -4.256, 15.288, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'CCF', 'Gare centrale · CCF', -4.2745, 15.2735, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'CMG', 'Commune de Moungali', -4.262, 15.263, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'MMG', 'Marché de Moungali', -4.2585, 15.2765, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'MBK', 'Rue Mbakas · croisement avenue de la Paix', -4.263, 15.279, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'PST', 'La Poste', -4.2715, 15.2855, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'PRF', 'Préfecture', -4.274, 15.2825, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'ABC', 'Cinéma ABC', -4.2625, 15.283, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'JVI', 'Jane Vialle', -4.245, 15.276, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'KLD', 'Koulounda', -4.238, 15.272, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'EPI', 'Épinard', -4.228, 15.28, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'CEG', 'CEG Liberté', -4.211, 15.286, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'LTS', 'Lycée Thomas-Sankara', -4.197, 15.3, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'NKO', 'Nkombo', -4.19, 15.304, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'MSG', 'Marché de Massengo', -4.184, 15.3, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'MKB', 'Makabandilou', -4.175, 15.303, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'ACM', 'Académie militaire', -4.17, 15.312, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'UKI', 'Université de Kintélé', -4.152, 15.347, '{bus,taxi}', false, false, 'poi')
on conflict (city_id, code) do update set name = excluded.name, lat = excluded.lat, lng = excluded.lng, is_hub = excluded.is_hub;
insert into line_templates (id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min, first_departure, last_departure, fleet_needed, source) values
 ('00000000-0000-0000-0000-0000000c0230', '00000000-0000-0000-0000-00000000b002', '22', 'Hôpital de Talangaï – Gare centrale · CCF (par Ebina, Chacona, Slogan)', 'bus', '#b3462e', 10, 20, '05:00', '22:00', 10, 'Réseau Brazzaville · 10,6 km · ≈42 min · positions à confirmer')
on conflict (city_id, code) do update set name = excluded.name, color = excluded.color, headway_peak_min = excluded.headway_peak_min, headway_offpeak_min = excluded.headway_offpeak_min, fleet_needed = excluded.fleet_needed, source = excluded.source;
delete from line_template_stops where template_id = (select id from line_templates where city_id = '00000000-0000-0000-0000-00000000b002' and code = '22');
insert into line_template_stops (template_id, seq, stop_id, km, minutes)
select t.id, v.seq, s.id, v.km, v.mn from (values (0, 'HTA', 0.00, 0), (1, 'EBI', 2.22, 9), (2, 'CHA', 4.82, 19), (3, 'SLO', 7.24, 29), (4, 'CCF', 10.64, 42)) v(seq, code, km, mn)
join stops s on s.code = v.code and s.city_id = '00000000-0000-0000-0000-00000000b002'
join line_templates t on t.city_id = '00000000-0000-0000-0000-00000000b002' and t.code = '22';
insert into line_templates (id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min, first_departure, last_departure, fleet_needed, source) values
 ('00000000-0000-0000-0000-0000000c0231', '00000000-0000-0000-0000-00000000b002', '23', 'La Couronne (boucle CCF – Aéroport – Moungali – Gare centrale – Poste)', 'bus', '#6b3fa0', 10, 20, '05:00', '22:00', 15, 'Réseau Brazzaville · 15,6 km · ≈67 min · positions à confirmer')
on conflict (city_id, code) do update set name = excluded.name, color = excluded.color, headway_peak_min = excluded.headway_peak_min, headway_offpeak_min = excluded.headway_offpeak_min, fleet_needed = excluded.fleet_needed, source = excluded.source;
delete from line_template_stops where template_id = (select id from line_templates where city_id = '00000000-0000-0000-0000-00000000b002' and code = '23');
insert into line_template_stops (template_id, seq, stop_id, km, minutes)
select t.id, v.seq, s.id, v.km, v.mn from (values (0, 'CCF', 0.00, 0), (1, 'MAY', 4.43, 18), (2, 'CMG', 6.50, 27), (3, 'MOU', 8.00, 34), (4, 'MMG', 8.81, 37), (5, 'MBK', 9.55, 41), (6, 'GCB', 11.74, 50), (7, 'PST', 13.85, 59), (8, 'CCF', 15.63, 67)) v(seq, code, km, mn)
join stops s on s.code = v.code and s.city_id = '00000000-0000-0000-0000-00000000b002'
join line_templates t on t.city_id = '00000000-0000-0000-0000-00000000b002' and t.code = '23';
insert into line_templates (id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min, first_departure, last_departure, fleet_needed, source) values
 ('00000000-0000-0000-0000-0000000c0232', '00000000-0000-0000-0000-00000000b002', '24', 'Préfecture – Marché de Kintélé (par Moungali, Talangaï, Mikalou, Massengo, Djiri)', 'bus', '#1d7f5f', 8, 15, '05:00', '22:00', 30, 'Réseau Brazzaville · 31,2 km · ≈113 min · positions à confirmer')
on conflict (city_id, code) do update set name = excluded.name, color = excluded.color, headway_peak_min = excluded.headway_peak_min, headway_offpeak_min = excluded.headway_offpeak_min, fleet_needed = excluded.fleet_needed, source = excluded.source;
delete from line_template_stops where template_id = (select id from line_templates where city_id = '00000000-0000-0000-0000-00000000b002' and code = '24');
insert into line_template_stops (template_id, seq, stop_id, km, minutes)
select t.id, v.seq, s.id, v.km, v.mn from (values (0, 'PRF', 0.00, 0), (1, 'ABC', 1.66, 6), (2, 'MOU', 3.57, 13), (3, 'JVI', 5.29, 19), (4, 'KLD', 6.45, 24), (5, 'EPI', 8.30, 30), (6, 'HTA', 11.98, 43), (7, 'TAL', 13.51, 49), (8, 'CEG', 14.75, 53), (9, 'MIK', 16.83, 61), (10, 'LTS', 17.75, 64), (11, 'NKO', 18.91, 69), (12, 'MSG', 19.95, 73), (13, 'MKB', 21.32, 78), (14, 'ACM', 22.81, 83), (15, 'DJI', 24.14, 88), (16, 'KST', 28.76, 104), (17, 'UKI', 30.30, 109), (18, 'KMA', 31.18, 113)) v(seq, code, km, mn)
join stops s on s.code = v.code and s.city_id = '00000000-0000-0000-0000-00000000b002'
join line_templates t on t.city_id = '00000000-0000-0000-0000-00000000b002' and t.code = '24';
insert into transfers (from_stop_id, to_stop_id, walk_minutes, note)
select a.id, b.id, w, n from (values
  ('CCF','GCB',3,'CCF ↔ Gare centrale'),
  ('GCB','CCF',3,'CCF ↔ Gare centrale'),
  ('PRF','PST',4,'Préfecture ↔ Poste'),
  ('PST','PRF',4,'Préfecture ↔ Poste'),
  ('EBI','TAL',4,'Mairie ↔ marché de Talangaï'),
  ('TAL','EBI',4,'Mairie ↔ marché de Talangaï')) v(f, t, w, n)
join stops a on a.code = v.f and a.city_id = '00000000-0000-0000-0000-00000000b002' join stops b on b.code = v.t and b.city_id = '00000000-0000-0000-0000-00000000b002'
on conflict (from_stop_id, to_stop_id) do nothing;
select apply_line_templates(cc.company_id, cc.city_id) as lignes_creees from company_cities cc join companies co on co.id = cc.company_id
where cc.city_id = '00000000-0000-0000-0000-00000000b002' and (cardinality(co.modes) = 0 or 'bus' = any (co.modes));
