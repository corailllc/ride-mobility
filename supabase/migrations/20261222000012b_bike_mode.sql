-- Nouveau mode : vélo et trottinette en libre-service (région DMV). Fichier seul : la valeur doit être validée avant usage.
alter type transport_mode add value if not exists 'bike';
