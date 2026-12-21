# RIDE Mobility

Plateforme de transport multimodal (MaaS) de Corail LLC : bus, taxi, navette fluviale, tram et train, avec billettique unique (Go Pass), franchise de correspondance de 90 minutes et paiement Corail Pay.

## Le dépôt

| Dossier | Contenu |
|---|---|
| [`supabase/`](supabase/) | **Base de données commune** (PostgreSQL / Supabase) : schéma, règles métier, sécurité par rôle, données de départ, fonctions serveur Corail Pay |
| [`app/`](app/) | **Les 4 applications** (React + TypeScript, une seule base de code) |
| [`landing/`](landing/) | Site vitrine statique |

## Les 4 applications

Toutes lisent et écrivent dans la même base. Chaque utilisateur ne voit que ce que son rôle autorise (sécurité appliquée par la base, pas par l'interface).

| App | Rôles | Ce qu'on y fait |
|---|---|---|
| `app/super-console/` — **Super console Corail LLC** | super admin | Pays, compagnies et leurs villes, villes (validation des villes proposées), arrêts sur carte, correspondances multimodales, tarifs de référence par ville et par mode, abonnements, comptes marchands Corail Pay, transactions, utilisateurs, journal |
| `app/console/` — **Console de la compagnie** | administrateur, régulateur | Tableau de bord temps réel, dispatching (chauffeur + véhicule + ligne), flotte, chauffeurs et métiers, équipe, villes, lignes et tracé arrêt par arrêt, arrêts, tarifs propres à la compagnie, abonnements, recettes et validations |
| `app/driver/` — **App chauffeur** | chauffeur | Interface selon le métier : **bus / tram / train** (ligne arrêt par arrêt, validation des Go Pass), **taxi** (courses à accepter, étapes, gains du jour), **navette fluviale** (embarquement, jauge, départs). Position GPS envoyée à la salle de contrôle |
| `app/passenger/` — **App client** | voyageur | Accueil (recherche, carte, destinations, choix du mode), itinéraires, taxi, Go Pass avec QR code, billets et abonnements, paiement Corail Pay, historique, compte |

## Règles métier (dans la base)

- **Tarif** : la règle de la compagnie, si elle existe, remplace celle de la ville. Types : forfait, distance + durée (avec minimum), zone.
- **Franchise de 90 minutes** : le premier passage d'un billet ouvre la fenêtre ; les passages suivants, sur tous les modes, sont des correspondances gratuites. Ensuite, un nouveau billet est requis.
- **Ordre de validation** : abonnement actif → correspondance dans la fenêtre → nouveau billet payé.
- **Paiement** : l'app crée une intention ; seul le webhook Corail Pay (clé de service) peut la confirmer. Un webhook rejoué ne délivre pas deux billets.
- **Villes** : une compagnie peut proposer une ville (brouillon) ; Corail l'active.

Tests : `cd app && npm run test:db` (35 vérifications : tarifs, franchise, abonnement, paiement, taxi, droits de chaque rôle).

## Lancer en mode démo (sans serveur)

```bash
cd app
npm install
npm run dev        # http://localhost:5173
```

Sans variables Supabase, les apps démarrent en **mode démo** : la vraie base PostgreSQL (mêmes migrations) tourne dans le navigateur et ses données sont partagées entre les onglets. Exemple : achetez un billet dans l'app client, ouvrez l'app chauffeur dans un autre onglet, validez le code du Go Pass, puis suivez la recette dans la console. Les comptes de démo sont proposés sur l'écran de connexion.

## Passer en production (Supabase)

1. Créer un projet Supabase, puis : `supabase link`, `supabase db push`, `psql … -f supabase/seed.sql`.
2. Créer votre compte, puis vous nommer super admin :
   `update profiles set role = 'super_admin' where id = (select id from auth.users where email = 'vous@corail-holding.com');`
3. Secrets des fonctions : `supabase secrets set CORAIL_PAY_API_URL=… CORAIL_PAY_API_KEY=… CORAIL_PAY_WEBHOOK_SECRET=… CORAIL_PAY_NETWORK_MERCHANT_ID=…`
4. Déployer : `supabase functions deploy corail-pay-checkout invite-user` et `supabase functions deploy corail-pay-webhook --no-verify-jwt`.
5. Dans `app/.env` : `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY`, puis `npm run build`.

**À aligner avec l'équipe Corail Pay** : le format d'appel (`POST /v1/checkout-sessions`) et la signature du webhook (`X-CorailPay-Signature`, HMAC-SHA256) sont des hypothèses écrites dans `supabase/functions/`. Le reste de la plateforme n'en dépend pas.

## Déploiement

Le workflow GitHub Actions publie sur GitHub Pages la landing page à la racine et les 4 apps (démo) sous `/app/`. À activer une fois : *Settings › Pages › Source : GitHub Actions*. Avec les secrets `VITE_SUPABASE_URL` et `VITE_SUPABASE_ANON_KEY` dans le dépôt, les apps publiées se connectent à Supabase au lieu du mode démo.

Pour les stores, les apps chauffeur et client se packagent avec Capacitor (une coquille par app pointant sur `driver/` ou `passenger/`).

## Données de départ

- Ouesso : 14 arrêts, lignes 10 (Port d'ATC – Mokéko, 16,7 km) et 11 (Aéroport – Ketta), coordonnées OpenStreetMap ; position de Ketta à confirmer.
- Tarifs : **hypothèses de marché à valider** — bus 150 FCFA, navette 500 FCFA, taxi 500 FCFA + 150 FCFA/km + 25 FCFA/min (minimum 1 000), pass semaine 3 000, pass mensuel 10 000.
- Flotte : 19 bus électriques (modèle à confirmer par appel d'offres), 2 taxis, 1 navette.

## Landing page

`landing/index.html` (HTML et CSS, sans build) et `landing/assets/`. Contenu : les modes, le bus articulé 18 m, le bus connecté 5G, les stations, les villes, l'app passager, l'écosystème et la billettique.

## Sources

- Limites de Brazzaville et arrondissements : OpenStreetMap, relation 16370691 (© contributeurs OpenStreetMap, ODbL)
- Arrêts de Ouesso : OpenStreetMap (ODbL)
- Photos et plan du bus : Yutong, constructeur candidat
