// Base PostgreSQL de démonstration, dans le navigateur (IndexedDB).
// Un seul onglet « leader » ouvre la base ; les autres onglets des 4 apps
// passent par lui, donc toutes les apps voient les mêmes données.
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { worker } from '@electric-sql/pglite/worker';
import stub from './auth-stub.sql?raw';
import seed from '../../../../supabase/seed.sql?raw';
import congo from '../../../../supabase/congo.sql?raw';
import bzv from '../../../../supabase/brazzaville_bus.sql?raw';
import nav from '../../../../supabase/brazzaville_navette.sql?raw';
import bzv2 from '../../../../supabase/brazzaville_bus_2.sql?raw';
import bzv3 from '../../../../supabase/brazzaville_reseau_3.sql?raw';
import abj from '../../../../supabase/abidjan.sql?raw';
import dmv from '../../../../supabase/dmv.sql?raw';
import pnr from '../../../../supabase/pointe_noire_bus.sql?raw';
import icg from '../../../../supabase/intercity_congo.sql?raw';
import sup from '../../../../supabase/taxi_supplements.sql?raw';
import cfco from '../../../../supabase/cfco.sql?raw';
import demo from './demo.sql?raw';

const migrations = import.meta.glob('../../../../supabase/migrations/*.sql', {
  query: '?raw', import: 'default', eager: true,
}) as Record<string, string>;

worker({
  async init() {
    const db = await PGlite.create('idb://ride-demo-12', { extensions: { pgcrypto }, relaxedDurability: true });
    const r = await db.query<{ t: string | null }>(`select to_regclass('public.countries')::text as t`);
    if (!r.rows[0].t) {
      await db.exec(stub);
      for (const k of Object.keys(migrations).sort()) await db.exec(migrations[k]);
      await db.exec(`grant usage on schema public to anon, authenticated;
        grant all on all tables in schema public to anon, authenticated;
        grant all on all sequences in schema public to anon, authenticated;`);
      await db.exec(seed);
      await db.exec(congo);
      await db.exec(bzv);
      await db.exec(nav);
      await db.exec(bzv2);
      await db.exec(bzv3);
      await db.exec(abj);
      await db.exec(dmv);
      await db.exec(pnr);
      await db.exec(icg);
      await db.exec(sup);
      await db.exec(cfco);
      await db.exec(demo);
    }
    return db;
  },
});
