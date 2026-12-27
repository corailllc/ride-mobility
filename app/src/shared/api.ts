// Couche d'accès aux données commune aux 4 apps.
// Deux implémentations : Supabase (production) et démo (PostgreSQL dans le
// navigateur, mêmes migrations SQL, données partagées entre onglets).

export type Row = Record<string, any>;
export type Eq = Record<string, string | number | boolean | null>;

export interface SelectOpts {
  eq?: Eq;
  in?: Record<string, (string | number)[]>;
  gte?: Record<string, string | number>;
  order?: string;
  desc?: boolean;
  limit?: number;
}

export interface DemoUser { id: string; email: string; full_name: string; role: string; label: string }

export interface Api {
  mode: 'supabase' | 'demo';
  userId(): string | null;
  onAuth(cb: (uid: string | null) => void): () => void;
  signIn(email: string, password: string): Promise<void>;
  /** Crée un compte ; renvoie needsConfirm si un e-mail de confirmation a été envoyé */
  signUp(email: string, password: string, fullName: string, phone?: string): Promise<{ needsConfirm: boolean } | void>;
  /** Envoie un lien de réinitialisation du mot de passe */
  resetPassword?(email: string): Promise<void>;
  /** Définit un nouveau mot de passe (après le lien de réinitialisation) */
  updatePassword?(password: string): Promise<void>;
  /** Appelé quand l'utilisateur revient par un lien de réinitialisation */
  onRecovery?(cb: () => void): () => void;
  signOut(): Promise<void>;
  demoUsers?(): Promise<DemoUser[]>;
  signInAs?(id: string): Promise<void>;
  resetDemo?(): Promise<void>;
  select<T = Row>(table: string, opts?: SelectOpts): Promise<T[]>;
  insert<T = Row>(table: string, rows: Row | Row[]): Promise<T[]>;
  update<T = Row>(table: string, eq: Eq, patch: Row): Promise<T[]>;
  remove(table: string, eq: Eq): Promise<void>;
  /** set: true pour une fonction qui renvoie plusieurs lignes */
  rpc<T = any>(fn: string, args?: Row, opts?: { set?: boolean }): Promise<T>;
  /** Crée un compte (personnel ou chauffeur) et lui attribue un rôle */
  invite(email: string, fullName: string, role: string, companyId: string | null): Promise<string>;
  /** Envoie un paiement en attente vers Corail Pay */
  checkout(paymentId: string): Promise<{ url?: string; simulated?: boolean; session?: string; external?: boolean }>;
  /** Mode démo : état d'une session Corail Pay de test (paid, unpaid…) */
  paymentStatus?(session: string): Promise<string>;
  /** production : au retour de Corail Pay, vérifie la session et délivre le titre si payée */
  verifyPayment?(paymentId: string): Promise<string>;
  /** fichier (image, vidéo) déposé dans un dossier public du stockage ; renvoie son adresse */
  uploadMedia?(file: File, bucket: string): Promise<string>;
  /** pièce justificative déposée dans un dossier privé ; renvoie sa référence « dossier/chemin » */
  uploadPrivate?(file: File, bucket: string): Promise<string>;
  /** adresse temporaire (1 h) pour afficher une pièce privée */
  fileUrl?(ref: string): Promise<string | null>;
  /** Mode démo : simule la réponse de Corail Pay */
  simulatePayment?(paymentId: string, success: boolean): Promise<void>;
  /** Appel d'une fonction serveur (Edge Function) */
  invoke<T = any>(fn: string, body: Row): Promise<T>;
  /** Abonnement aux changements (temps réel en production, sondage en démo) */
  watch(tables: string[], cb: () => void): () => void;
}

let current: Api | null = null;

export async function getApi(): Promise<Api> {
  if (current) return current;
  const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
  if (url && key) {
    const { createSupabaseApi } = await import('./supabaseApi');
    current = createSupabaseApi(url, key);
  } else {
    const { createDemoApi } = await import('./demoApi');
    current = await createDemoApi();
    (window as any).__rideDemo = current; // inspection en mode démo
  }
  return current;
}
