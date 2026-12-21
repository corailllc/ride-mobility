# RIDE Mobility

Plateforme de transport multimodal (Congo) : sept applications sur une seule base Supabase.

## Liens

| | Production (Supabase) | Démo (données fictives, dans le navigateur) |
|---|---|---|
| Site | https://corailllc.github.io/ride-mobility/ | |
| App voyageur | https://corailllc.github.io/ride-mobility/app/passenger/ | https://corailllc.github.io/ride-mobility/demo/passenger/ |
| App chauffeur | https://corailllc.github.io/ride-mobility/app/driver/ | https://corailllc.github.io/ride-mobility/demo/driver/ |
| Console compagnie | https://corailllc.github.io/ride-mobility/app/console/ | https://corailllc.github.io/ride-mobility/demo/console/ |
| Super console Corail | https://corailllc.github.io/ride-mobility/app/super-console/ | https://corailllc.github.io/ride-mobility/demo/super-console/ |
| Borne taxi | https://corailllc.github.io/ride-mobility/app/kiosk/ | https://corailllc.github.io/ride-mobility/demo/kiosk/ |
| Tablette publicitaire | https://corailllc.github.io/ride-mobility/app/tablet/ | https://corailllc.github.io/ride-mobility/demo/tablet/ |
| Écran AVI | https://corailllc.github.io/ride-mobility/app/avi/ | https://corailllc.github.io/ride-mobility/demo/avi/ |
| APK Android (voyageur) | https://github.com/corailllc/ride-mobility/releases/download/apk-latest/ride-voyageur.apk | |

Réservation depuis le site : le formulaire ouvre l’app voyageur sur
`#voyager?from=POT&to=ELA&date=AAAA-MM-JJ&first=taxi&last=bus` (codes d’arrêts de la base) et lance la recherche.

## Structure

- `supabase/migrations` : schéma, logique métier, sécurité (RLS), vues, opérations, grandes lignes.
- `supabase/seed.sql`, `supabase/congo.sql` : référentiel Congo (Ouesso, Brazzaville, Pointe-Noire), compagnies, grandes lignes.
- `supabase/functions` : `corail-pay-checkout` (API `POST /api/v1/checkout/sessions`, XAF), `corail-pay-webhook`, `invite-user`, `mailchimp-sync`.
- `app/` : React + Vite, une page par application ; `npm run dev` (démo), `npm run build` (production), `npm run test:db`.
- `landing/` : site public. `.github/workflows` : déploiement GitHub Pages et APK (Capacitor).

## Secrets (Supabase › Edge Functions › Secrets)

`CORAIL_PAY_API_KEY` (compte Ride Mobility Congo · CG 977 62 9385, XAF), `CORAIL_PAY_WEBHOOK_SECRET`, `MAILCHIMP_API_KEY`. Ne jamais les mettre dans le code.
