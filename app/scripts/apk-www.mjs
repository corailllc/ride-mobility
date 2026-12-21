// Prépare le contenu de l'APK voyageur : l'app client (production, Supabase) en page d'accueil.
import fs from 'node:fs';
fs.rmSync('apk-www', { recursive: true, force: true });
fs.cpSync('dist', 'apk-www', { recursive: true, filter: (f) => !/pglite|pgcrypto|initdb|worker-/.test(f) });
fs.writeFileSync('apk-www/index.html', '<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="0;url=passenger/index.html"><title>RIDE</title>');
console.log('apk-www prêt');
