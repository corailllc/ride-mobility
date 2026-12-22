-- Nouveau mode : métro (Abidjan, ligne 1). Fichier seul : une valeur d'énumération doit être validée avant usage.
alter type transport_mode add value if not exists 'metro';
