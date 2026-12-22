-- =====================================================================
-- États-Unis · région DMV (Washington DC, Maryland, Virginie) : compte « Corail Mobility DMV », en dollars
-- Métro WMATA (6 lignes, stations principales), Metrobus (6 lignes), vélos et trottinettes
-- en libre-service, taxi. Positions approximatives ; numéros Metrobus antérieurs au réseau
-- « Better Bus » de 2025 ; tarifs, péages et suppléments = HYPOTHÈSES à valider.
-- =====================================================================
insert into countries (id, iso_code, name, currency_code, timezone, phone_prefix, vat_rate) values
 ('00000000-0000-0000-0000-0000000000f1', 'US', 'États-Unis', 'USD', 'America/New_York', '+1', 0)
on conflict (iso_code) do nothing;
insert into cities (id, country_id, name, lat, lng, status, launch_modes, launch_note) values
 ('00000000-0000-0000-0000-00000000b0f1', '00000000-0000-0000-0000-0000000000f1', 'Washington DMV (DC · Maryland · Virginie)', 38.9072, -77.0369, 'active', '{bus,taxi,metro,bike}',
  'Métro WMATA, Metrobus, vélos et trottinettes en libre-service, taxi · paiement Corail Pay en dollars')
on conflict (country_id, name) do update set status = 'active', launch_modes = excluded.launch_modes, launch_note = excluded.launch_note;
insert into stops (city_id, code, name, lat, lng, modes, is_hub, has_kiosk, kind) values
 ('00000000-0000-0000-0000-00000000b0f1', 'SHG', 'Shady Grove', 39.1199, -77.1646, '{metro,bus,taxi,bike}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'RCK', 'Rockville', 39.0844, -77.146, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'NBE', 'North Bethesda', 39.0481, -77.1131, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'BTH', 'Bethesda', 38.9843, -77.0941, '{metro,bus,taxi,bike}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'FRH', 'Friendship Heights', 38.9603, -77.0855, '{metro,bus,taxi,bike}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'WDP', 'Woodley Park', 38.925, -77.0525, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'DUP', 'Dupont Circle', 38.9096, -77.0434, '{metro,bus,taxi,bike}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'FGN', 'Farragut North', 38.9032, -77.0397, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'MCT', 'Metro Center', 38.8983, -77.0281, '{metro,bus,taxi,bike}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'GAL', 'Gallery Place–Chinatown', 38.8983, -77.0219, '{metro,bus,taxi,bike}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'UNS', 'Union Station', 38.8977, -77.0074, '{metro,bus,taxi,bike}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'NOM', 'NoMa–Gallaudet U', 38.907, -77.003, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'FTT', 'Fort Totten', 38.9519, -77.0022, '{metro,bus,taxi,bike}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'TAK', 'Takoma', 38.9751, -77.0177, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'SSP', 'Silver Spring', 38.9939, -77.031, '{metro,bus,taxi,bike}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'WHT', 'Wheaton', 39.0384, -77.0511, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'GLM', 'Glenmont', 39.0617, -77.0535, '{metro,bus,taxi,bike}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'VNA', 'Vienna', 38.8778, -77.2715, '{metro,bus,taxi,bike}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'DNL', 'Dunn Loring', 38.8833, -77.2288, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'WFC', 'West Falls Church', 38.9006, -77.189, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'EFC', 'East Falls Church', 38.8859, -77.1568, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'BAL', 'Ballston–MU', 38.8821, -77.1117, '{metro,bus,taxi,bike}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'CLA', 'Clarendon', 38.8867, -77.0954, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'ROS', 'Rosslyn', 38.8961, -77.0718, '{metro,bus,taxi,bike}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'FBT', 'Foggy Bottom–GWU', 38.9008, -77.0502, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'FGW', 'Farragut West', 38.9013, -77.042, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'MPS', 'McPherson Square', 38.9013, -77.0335, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'SMI', 'Smithsonian', 38.8881, -77.0283, '{metro,bus,taxi,bike}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'LEP', 'L’Enfant Plaza', 38.8848, -77.0219, '{metro,bus,taxi,bike}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'EMK', 'Eastern Market', 38.8846, -76.996, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'STA', 'Stadium–Armory', 38.8866, -76.9775, '{metro,bus,taxi,bike}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'MNA', 'Minnesota Ave', 38.8994, -76.9466, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'CHV', 'Cheverly', 38.9163, -76.9157, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'NCR', 'New Carrollton', 38.9478, -76.872, '{metro,bus,taxi,bike}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'BNR', 'Benning Road', 38.8907, -76.9381, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'LGO', 'Downtown Largo', 38.9008, -76.8441, '{metro,bus,taxi,bike}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'ASH', 'Ashburn', 39.0055, -77.4914, '{metro,bus,taxi,bike}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'IAD', 'Aéroport de Washington-Dulles (IAD)', 38.9559, -77.4479, '{metro,bus,taxi,bike}', true, false, 'airport'),
 ('00000000-0000-0000-0000-00000000b0f1', 'RTC', 'Reston Town Center', 38.953, -77.3604, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'WRE', 'Wiehle–Reston East', 38.9478, -77.3404, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'TYS', 'Tysons', 38.9208, -77.2224, '{metro,bus,taxi,bike}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'FRS', 'Franconia–Springfield', 38.7663, -77.168, '{metro,bus,taxi,bike}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'VDS', 'Van Dorn Street', 38.7994, -77.1291, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'KST', 'King St–Old Town', 38.8065, -77.0612, '{metro,bus,taxi,bike}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'BRD', 'Braddock Road', 38.8141, -77.0538, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'DCA', 'Aéroport Ronald-Reagan (DCA)', 38.8534, -77.044, '{metro,bus,taxi,bike}', true, false, 'airport'),
 ('00000000-0000-0000-0000-00000000b0f1', 'CRC', 'Crystal City', 38.8579, -77.0511, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'PTC', 'Pentagon City', 38.8627, -77.0596, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'PEN', 'Pentagon', 38.8694, -77.0538, '{metro,bus,taxi,bike}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'ARL', 'Arlington Cemetery', 38.8846, -77.0631, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'HUN', 'Huntington', 38.7939, -77.0752, '{metro,bus,taxi,bike}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'ARC', 'Archives', 38.8936, -77.0219, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'MVS', 'Mt Vernon Sq–Convention Center', 38.9054, -77.0219, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'BRA', 'Branch Ave', 38.8264, -76.9118, '{metro,bus,taxi,bike}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'SUI', 'Suitland', 38.8441, -76.9318, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'SAV', 'Southern Ave', 38.8411, -76.975, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'CGH', 'Congress Heights', 38.8455, -76.9883, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'ANA', 'Anacostia', 38.8622, -76.9953, '{metro,bus,taxi,bike}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'NVY', 'Navy Yard–Ballpark', 38.8765, -77.005, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'WTF', 'Waterfront', 38.8764, -77.0175, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'SHW', 'Shaw–Howard U', 38.9134, -77.0218, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'UST', 'U Street', 38.917, -77.028, '{metro,bus,taxi,bike}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'CLH', 'Columbia Heights', 38.9283, -77.0326, '{metro,bus,taxi,bike}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'GAP', 'Georgia Ave–Petworth', 38.9373, -77.0235, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'WHY', 'West Hyattsville', 38.9549, -76.9693, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'HYC', 'Hyattsville Crossing', 38.9653, -76.9563, '{metro,bus,taxi,bike}', false, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'CPK', 'College Park–U of Md', 38.9784, -76.9285, '{metro,bus,taxi,bike}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'GBT', 'Greenbelt', 39.011, -76.9112, '{metro,bus,taxi,bike}', true, false, 'station'),
 ('00000000-0000-0000-0000-00000000b0f1', 'B16A', '16th St & Arkansas Ave NW', 38.948, -77.0365, '{bus,taxi,bike}', false, false, 'stop'),
 ('00000000-0000-0000-0000-00000000b0f1', 'B16U', '16th St & U St NW', 38.9168, -77.0365, '{bus,taxi,bike}', false, false, 'stop'),
 ('00000000-0000-0000-0000-00000000b0f1', 'BFSQ', 'Franklin Square', 38.902, -77.031, '{bus,taxi,bike}', true, false, 'stop'),
 ('00000000-0000-0000-0000-00000000b0f1', 'BH12', 'H St NE & 12th St', 38.9002, -76.99, '{bus,taxi,bike}', false, false, 'stop'),
 ('00000000-0000-0000-0000-00000000b0f1', 'BOKL', 'Benning Rd & Oklahoma Ave NE', 38.8955, -76.97, '{bus,taxi,bike}', false, false, 'stop'),
 ('00000000-0000-0000-0000-00000000b0f1', 'BGTN', 'Georgetown · Wisconsin Ave & M St', 38.905, -77.063, '{bus,taxi,bike}', true, false, 'stop'),
 ('00000000-0000-0000-0000-00000000b0f1', 'BPSE', 'Pennsylvania Ave SE & Minnesota Ave', 38.873, -76.973, '{bus,taxi,bike}', false, false, 'stop'),
 ('00000000-0000-0000-0000-00000000b0f1', 'BCPG', 'Columbia Pike & Glebe Rd', 38.862, -77.088, '{bus,taxi,bike}', false, false, 'stop'),
 ('00000000-0000-0000-0000-00000000b0f1', 'BBCR', 'Baileys Crossroads', 38.85, -77.129, '{bus,taxi,bike}', false, false, 'stop'),
 ('00000000-0000-0000-0000-00000000b0f1', 'BANN', 'Annandale', 38.8304, -77.1964, '{bus,taxi,bike}', true, false, 'stop'),
 ('00000000-0000-0000-0000-00000000b0f1', 'BWHT', 'White House · Lafayette Square', 38.8995, -77.0365, '{bus,taxi,bike}', true, false, 'poi')
on conflict (city_id, code) do update set name = excluded.name, lat = excluded.lat, lng = excluded.lng, modes = excluded.modes, is_hub = excluded.is_hub, kind = excluded.kind;
delete from line_template_stops where template_id in (select id from line_templates where city_id = '00000000-0000-0000-0000-00000000b0f1');
with t(id, code, name, mode, color, pk, op, f, l, fl, src, stops) as (values
 ('00000000-0000-0000-0000-0000000c2000'::uuid, 'RD', 'Red Line Shady Grove – Glenmont', 'metro', '#bf0d3e', 5, 10, '05:00', '00:00', 33, 'WMATA Metrorail · 53.8 km · ≈76 min', array['SHG:0:0','RCK:4.69:6','NBE:10.12:14','BTH:18.13:24','FRH:21.17:28','WDP:26.51:35','DUP:28.59:39','FGN:29.44:40','MCT:30.70:42','GAL:31.29:44','UNS:32.67:46','NOM:33.88:48','FTT:39.38:56','TAK:42.57:60','SSP:45.20:64','WHT:50.97:72','GLM:53.83:76']),
 ('00000000-0000-0000-0000-0000000c2001'::uuid, 'OR', 'Orange Line Vienna – New Carrollton', 'metro', '#ed8b00', 8, 15, '05:00', '00:00', 18, 'WMATA Metrorail · 43.7 km · ≈64 min', array['VNA:0:0','DNL:4.12:6','WFC:8.46:12','EFC:12.01:17','BAL:16.33:22','CLA:17.98:25','ROS:20.51:29','FBT:22.64:32','FGW:23.43:34','MPS:24.24:35','MCT:24.87:37','SMI:26.11:39','LEP:26.85:41','EMK:29.31:44','STA:31.09:47','MNA:34.42:52','CHV:38.02:57','NCR:43.69:64']),
 ('00000000-0000-0000-0000-0000000c2002'::uuid, 'SV', 'Silver Line Ashburn – Downtown Largo', 'metro', '#919d9d', 8, 15, '05:00', '00:00', 26, 'WMATA Metrorail · 68.8 km · ≈95 min', array['ASH:0:0','IAD:7.34:10','RTC:15.67:20','WRE:17.68:23','TYS:29.38:38','EFC:36.95:48','BAL:41.26:54','CLA:42.92:56','ROS:45.44:60','FBT:47.57:63','FGW:48.36:65','MPS:49.17:67','MCT:49.80:68','SMI:51.05:70','LEP:51.78:72','EMK:54.24:76','STA:56.02:78','BNR:59.81:84','LGO:68.84:95']),
 ('00000000-0000-0000-0000-0000000c2003'::uuid, 'BL', 'Blue Line Franconia-Springfield – Downtown Largo', 'metro', '#009cde', 8, 15, '05:00', '00:00', 19, 'WMATA Metrorail · 48.0 km · ≈71 min', array['FRS:0:0','VDS:5.49:7','KST:12.02:16','BRD:13.19:18','DCA:18.08:25','CRC:18.96:26','PTC:19.96:28','PEN:20.94:30','ARL:23.00:33','ROS:24.64:36','FBT:26.77:39','FGW:27.55:41','MPS:28.36:42','MCT:29.00:44','SMI:30.24:46','LEP:30.97:48','EMK:33.44:51','STA:35.22:54','BNR:39.00:59','LGO:48.04:71']),
 ('00000000-0000-0000-0000-0000000c2004'::uuid, 'YL', 'Yellow Line Huntington – Mt Vernon Sq', 'metro', '#ffd100', 8, 15, '05:00', '00:00', 9, 'WMATA Metrorail · 17.1 km · ≈27 min', array['HUN:0:0','KST:2.04:3','BRD:3.21:5','DCA:8.10:12','CRC:8.97:14','PTC:9.97:15','PEN:10.96:17','LEP:14.54:22','ARC:15.61:24','GAL:16.19:26','MVS:17.06:27']),
 ('00000000-0000-0000-0000-0000000c2005'::uuid, 'GR', 'Green Line Branch Ave – Greenbelt', 'metro', '#00b140', 6, 12, '05:00', '00:00', 21, 'WMATA Metrorail · 36.9 km · ≈58 min', array['BRA:0:0','SUI:2.88:4','SAV:7.02:10','CGH:8.39:12','ANA:10.54:15','NVY:12.52:19','WTF:13.71:21','LEP:14.82:23','ARC:15.90:25','GAL:16.47:26','MVS:17.34:28','SHW:18.32:30','UST:19.05:31','CLH:20.50:34','GAP:21.90:36','FTT:24.60:40','WHY:27.76:45','HYC:29.53:47','CPK:32.62:52','GBT:36.93:58']),
 ('00000000-0000-0000-0000-0000000c2006'::uuid, 'S9', 'Metrobus 16th Street : Silver Spring – Franklin Square', 'bus', '#c8102e', 8, 15, '05:30', '23:00', 16, 'WMATA Metrobus · 14.2 km · ≈56 min', array['SSP:0:0','B16A:6.66:26','CLH:9.54:37','B16U:11.26:44','BFSQ:13.49:53','BWHT:14.21:56']),
 ('00000000-0000-0000-0000-0000000c2007'::uuid, 'X2', 'Metrobus H Street–Benning Road : Minnesota Ave – Lafayette Square', 'bus', '#c8102e', 8, 15, '05:00', '00:00', 12, 'WMATA Metrobus · 10.5 km · ≈43 min', array['MNA:0:0','BOKL:2.69:11','BH12:5.04:20','UNS:7.03:28','GAL:8.67:35','MPS:10.04:41','BWHT:10.47:43']),
 ('00000000-0000-0000-0000-0000000c2008'::uuid, '70', 'Metrobus Georgia Ave – 7th St : Silver Spring – Archives', 'bus', '#c8102e', 10, 15, '05:00', '00:00', 13, 'WMATA Metrobus · 14.5 km · ≈57 min', array['SSP:0:0','GAP:8.23:31','SHW:11.69:45','MVS:12.84:50','ARC:14.55:57']),
 ('00000000-0000-0000-0000-0000000c2009'::uuid, '30S', 'Metrobus Wisconsin–Pennsylvania Ave : Friendship Heights – Southern Ave', 'bus', '#c8102e', 12, 20, '05:30', '23:30', 17, 'WMATA Metrobus · 24.2 km · ≈95 min', array['FRH:0:0','BGTN:8.38:32','FBT:9.95:39','BWHT:11.50:45','ARC:13.35:52','EMK:16.54:65','BPSE:19.63:77','SAV:24.24:95']),
 ('00000000-0000-0000-0000-0000000c2010'::uuid, '16A', 'Metrobus Columbia Pike : Pentagon – Annandale', 'bus', '#c8102e', 12, 20, '05:30', '23:00', 12, 'WMATA Metrobus · 17.0 km · ≈66 min', array['PEN:0:0','BCPG:4.00:16','BBCR:8.93:35','BANN:17.03:66']),
 ('00000000-0000-0000-0000-0000000c2011'::uuid, '5A', 'Metrobus express aéroports : Rosslyn – Dulles (IAD)', 'bus', '#5b6770', 30, 45, '05:30', '23:30', 5, 'WMATA Metrobus · 40.0 km · ≈61 min', array['ROS:0:0','TYS:15.98:24','WRE:28.75:44','IAD:39.95:61'])
), up as (
 insert into line_templates (id, city_id, code, name, mode, color, headway_peak_min, headway_offpeak_min, first_departure, last_departure, fleet_needed, source)
 select id, '00000000-0000-0000-0000-00000000b0f1', code, name, mode::transport_mode, color, pk, op, f::time, l::time, fl, src from t
 on conflict (city_id, code) do update set name = excluded.name, mode = excluded.mode, color = excluded.color, headway_peak_min = excluded.headway_peak_min, headway_offpeak_min = excluded.headway_offpeak_min, first_departure = excluded.first_departure, last_departure = excluded.last_departure, fleet_needed = excluded.fleet_needed, source = excluded.source
 returning id, code
)
insert into line_template_stops (template_id, seq, stop_id, km, minutes)
select up.id, x.ord - 1, s.id, split_part(x.v, ':', 2)::numeric, split_part(x.v, ':', 3)::int
from t join up on up.code = t.code
cross join lateral unnest(t.stops) with ordinality x(v, ord)
join stops s on s.city_id = '00000000-0000-0000-0000-00000000b0f1' and s.code = split_part(x.v, ':', 1);
-- Tarifs de référence (HYPOTHÈSES, en dollars) : Metrobus 2,25 $ (correspondances 2 h), métro selon la distance
-- (2,25 à 6,75 $), vélo/trottinette 1 $ + 0,15 $/min, taxi 3,50 $ + 1,50 $/km, supplément aéroport 3 $
delete from fare_policies where city_id = '00000000-0000-0000-0000-00000000b0f1' and company_id is null;
insert into fare_policies (city_id, mode, fare_type, base_amount, per_km, per_minute, min_amount, max_amount, transfer_window_min, airport_fee) values
 ('00000000-0000-0000-0000-00000000b0f1', 'bus', 'flat', 2.25, 0, 0, 0, null, 120, 0),
 ('00000000-0000-0000-0000-00000000b0f1', 'metro', 'distance', 1.60, 0.30, 0, 2.25, 6.75, 0, 0),
 ('00000000-0000-0000-0000-00000000b0f1', 'bike', 'distance', 1.00, 0, 0.15, 1.00, null, 0, 0),
 ('00000000-0000-0000-0000-00000000b0f1', 'taxi', 'distance', 3.50, 1.50, 0, 5.00, null, 0, 3.00);
insert into toll_points (city_id, name, lat, lng, radius_km, amount, note) values
 ('00000000-0000-0000-0000-00000000b0f1', 'Dulles Toll Road · barrière principale', 38.9520, -77.3330, 0.8, 4.00, 'Hypothèse à vérifier'),
 ('00000000-0000-0000-0000-00000000b0f1', 'Dulles Greenway', 39.0030, -77.4550, 1.0, 5.80, 'Hypothèse à vérifier'),
 ('00000000-0000-0000-0000-00000000b0f1', 'Intercounty Connector (MD 200)', 39.0890, -77.0560, 1.0, 2.50, 'Hypothèse à vérifier')
on conflict (city_id, name) do update set lat = excluded.lat, lng = excluded.lng, amount = excluded.amount;
insert into companies (id, country_id, name, contact_email, modes, call_prefix) values
 ('00000000-0000-0000-0000-00000000a0f1', '00000000-0000-0000-0000-0000000000f1', 'Corail Mobility DMV', 'mobility-dmv@corail-holding.com', '{bus,taxi,metro,bike}', 'US')
on conflict (id) do update set name = excluded.name, modes = excluded.modes;
insert into corail_pay_accounts (company_id, merchant_id, environment, enabled) values ('00000000-0000-0000-0000-00000000a0f1', 'CG 977 62 9385', 'sandbox', true)
on conflict (company_id) do update set merchant_id = excluded.merchant_id, enabled = true;
insert into company_cities values ('00000000-0000-0000-0000-00000000a0f1', '00000000-0000-0000-0000-00000000b0f1') on conflict do nothing;
select apply_line_templates('00000000-0000-0000-0000-00000000a0f1', '00000000-0000-0000-0000-00000000b0f1');
insert into vehicles (company_id, city_id, mode, fleet_number, plate, model, capacity, status, last_lat, last_lng)
select '00000000-0000-0000-0000-00000000a0f1', '00000000-0000-0000-0000-00000000b0f1', v.mode::transport_mode, v.fn, v.pl, v.md, v.cap, 'in_service', v.la, v.lo from (values
  ('bus', 'DB-101', 'DC-B101', 'Bus électrique 40 ft', 75, 38.9010, -77.0330),
  ('metro', 'DM-201', 'WMATA-7000-01', 'Rame série 7000', 800, 38.8983, -77.0281),
  ('taxi', 'DT-301', 'DC-T301', 'Berline électrique', 4, 38.9000, -77.0200),
  ('taxi', 'DT-302', 'VA-T302', 'SUV électrique', 6, 38.8600, -77.0500),
  ('bike', 'DV-401', 'VELO-401', 'Vélo à assistance électrique', 1, 38.9090, -77.0430),
  ('bike', 'DV-402', 'TROT-402', 'Trottinette électrique', 1, 38.8980, -77.0220)) v(mode, fn, pl, md, cap, la, lo)
where not exists (select 1 from vehicles x where x.plate = v.pl);
