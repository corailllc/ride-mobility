-- Brazzaville · ligne 25 (Mfilou par Moukondo, Sadelmi et le contournement de l’aéroport)
-- et desserte des hôpitaux. Positions APPROXIMATIVES, à relever sur le terrain.
insert into stops (city_id, code, name, lat, lng, modes, is_hub, has_kiosk, kind) values
 ('00000000-0000-0000-0000-00000000b002', 'SAD', 'Sadelmi', -4.2470, 15.2440, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'MCP', 'Ma Campagne · contournement de l’aéroport', -4.2610, 15.2330, '{bus,taxi}', false, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'HMF', 'Hôpital de Mfilou', -4.2920, 15.2150, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'HMK', 'Hôpital de base de Makélékélé', -4.3020, 15.2480, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'HCA', 'Hôpital central des armées Pierre-Mobengo', -4.2840, 15.2560, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'HBG', 'Hôpital mère-enfant Blanche-Gomez', -4.2570, 15.2830, '{bus,taxi}', true, false, 'poi'),
 ('00000000-0000-0000-0000-00000000b002', 'HDJ', 'Hôpital de référence de Djiri', -4.1760, 15.3090, '{bus,taxi}', true, false, 'poi')
on conflict (city_id, code) do update set name = excluded.name, lat = excluded.lat, lng = excluded.lng, is_hub = excluded.is_hub;

insert into line_templates (id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min, first_departure, last_departure, fleet_needed, source) values
 ('00000000-0000-0000-0000-0000000c0233', '00000000-0000-0000-0000-00000000b002', '25', 'Gare centrale · CCF – Hôpital de Mfilou (par Moukondo, Sadelmi, contournement de l’aéroport)', 'bus', '#a0336b', 10, 20, '05:00', '22:00', 12, 'Réseau Brazzaville · positions à confirmer')
on conflict (city_id, code) do update set name = excluded.name, color = excluded.color, source = excluded.source;
delete from line_template_stops where template_id = '00000000-0000-0000-0000-0000000c0233';
insert into line_template_stops (template_id, seq, stop_id)
select '00000000-0000-0000-0000-0000000c0233', v.seq, s.id from (values (0, 'CCF'), (1, 'MOU'), (2, 'MOK'), (3, 'SAD'), (4, 'MCP'), (5, 'MFI'), (6, 'HMF')) v(seq, code)
join stops s on s.code = v.code and s.city_id = '00000000-0000-0000-0000-00000000b002';
update line_template_stops set km = 0, minutes = 0 where template_id = '00000000-0000-0000-0000-0000000c0233';
-- vitesse de référence 16 km/h pour la nouvelle ligne
update line_template_stops set km = 1, minutes = 7 where template_id = '00000000-0000-0000-0000-0000000c0233' and seq = 6;
select recompute_template('00000000-0000-0000-0000-0000000c0233');

-- Hôpitaux desservis par les lignes existantes
select template_insert_stop('00000000-0000-0000-0000-00000000b002', '1', 'MAK', 'HMK');
select template_insert_stop('00000000-0000-0000-0000-00000000b002', '5', 'MAK', 'HMK');
select template_insert_stop('00000000-0000-0000-0000-00000000b002', '6', 'CHU', 'HCA');
select template_insert_stop('00000000-0000-0000-0000-00000000b002', '5', 'BAC', 'HCA');
select template_insert_stop('00000000-0000-0000-0000-00000000b002', '2', 'GRB', 'HBG');
select template_insert_stop('00000000-0000-0000-0000-00000000b002', '23', 'MMG', 'HBG');
select template_insert_stop('00000000-0000-0000-0000-00000000b002', '24', 'ACM', 'HDJ');
select template_insert_stop('00000000-0000-0000-0000-00000000b002', '2', 'DJI', 'HDJ');
select template_insert_stop('00000000-0000-0000-0000-00000000b002', '4', '^', 'HMF');

-- Lignes des compagnies : création de la 25 et report des nouveaux arrêts
select apply_line_templates(cc.company_id, cc.city_id) from company_cities cc join companies co on co.id = cc.company_id
where cc.city_id = '00000000-0000-0000-0000-00000000b002' and (cardinality(co.modes) = 0 or 'bus' = any (co.modes));
select resync_lines_from_templates('00000000-0000-0000-0000-00000000b002');
