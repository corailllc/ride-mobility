export const MODES = ['bus', 'taxi', 'navette', 'metro', 'bike', 'train', 'tram', 'autocar', 'scooter'] as const;
export type Mode = (typeof MODES)[number];

export const MODE_LABEL: Record<string, string> = {
  bus: 'Bus', taxi: 'Taxi', navette: 'Navette fluviale', metro: 'Métro', bike: 'Vélo · trottinette', train: 'Train', tram: 'Tram', autocar: 'Autocar', scooter: 'Moto-taxi',
};
export const MODE_COLOR: Record<string, string> = {
  bus: '#3f9446', taxi: '#2f7fc1', navette: '#d4a017', metro: '#c8102e', bike: '#e2557a', train: '#274a72', tram: '#5b6fd6', autocar: '#c2571a', scooter: '#8a5cc7',
};
// Nom du métier dans l'app chauffeur
export const DRIVER_JOB: Record<string, string> = {
  bus: 'Conducteur de bus', taxi: 'Chauffeur de taxi', navette: 'Pilote de navette', metro: 'Conducteur de métro',
  train: 'Conducteur de train', tram: 'Conducteur de tram', autocar: 'Conducteur d’autocar', scooter: 'Conducteur de moto-taxi',
};

export const ROLE_LABEL: Record<string, string> = {
  super_admin: 'Super admin Corail', company_admin: 'Administrateur', dispatcher: 'Régulateur',
  driver: 'Chauffeur', passenger: 'Voyageur',
};
export const STATUS_LABEL: Record<string, string> = {
  draft: 'Brouillon', active: 'Actif', suspended: 'Suspendu', archived: 'Archivé',
  available: 'Disponible', in_service: 'En service', maintenance: 'Maintenance', out_of_service: 'Hors service',
  planned: 'Planifié', in_progress: 'En cours', completed: 'Terminé', cancelled: 'Annulé',
  requested: 'En attente', accepted: 'Acceptée', arrived: 'Chauffeur arrivé',
  paid: 'Payé', expired: 'Expiré', refunded: 'Remboursé',
  pending: 'En attente', succeeded: 'Réussi', failed: 'Échoué',
  sandbox: 'Test (sandbox)', production: 'Production',
  issued: 'Émise', scheduled: 'Programmé', boarding: 'Embarquement', departed: 'Parti', held: 'En attente de paiement', confirmed: 'Confirmée', used: 'Utilisé',
  info: 'Info', warning: 'Perturbation', blocking: 'Interruption',
};
export const FARE_TYPE_LABEL: Record<string, string> = {
  flat: 'Forfait', distance: 'Distance et durée', zone: 'Par zone',
};
export const ENERGY_LABEL: Record<string, string> = {
  electric: 'Électrique', hybrid: 'Hybride', diesel: 'Diesel', petrol: 'Essence',
};
export const PURPOSE_LABEL: Record<string, string> = {
  ticket: 'Billet', pass: 'Abonnement', ride: 'Course', wallet_topup: 'Recharge', booking: 'Voyage',
};
export const DEVICE_LABEL: Record<string, string> = {
  validator: 'Valideur', ticket_reader: 'Lecteur de tickets', tpe: 'TPE Corail Pay', kiosk: 'Borne taxi (partenaire)',
  tablet: 'Tablette publicitaire', avi_screen: 'Écran AVI (station)', router: 'Routeur 5G (portail Corail Telecom)',
};
export const CHANNEL_LABEL: Record<string, string> = { app: 'App', tpe: 'TPE', kiosk: 'Borne', cash: 'Espèces', account: 'En compte' };
export const CLIENT_KIND: Record<string, string> = { venue: 'Partenaire (hôtel, restaurant…)', business: 'Entreprise', public: 'Administration', advertiser: 'Annonceur' };
export const duration = (min: number) => min < 60 ? `${Math.round(min)} min` : `${Math.floor(min / 60)} h ${String(Math.round(min % 60)).padStart(2, '0')}`;
/** Nombre à la française (virgule décimale) */
export const num = (n: number | string | null | undefined, d = 1) => n == null || n === '' ? '—' : Number(n).toLocaleString('fr-FR', { maximumFractionDigits: d });

// Devise courante (celle de la ville choisie) : FCFA sans centimes (XAF, XOF), dollar au cent
let CUR = 'XAF';
export const setMoneyCurrency = (c?: string | null) => { if (c) CUR = c; };
export const currentCurrency = () => CUR;
export const isCfa = (c = CUR) => c === 'XAF' || c === 'XOF';
export const money = (n: number | null | undefined, cur?: string | null) => {
  const c = cur || CUR;
  if (n == null) return '—';
  // espace insécable normale : l'espace fine (U+202F) n'existe pas dans toutes les polices
  if (isCfa(c)) return new Intl.NumberFormat('fr-FR').format(Math.round(Number(n))).replace(/\u202f/g, '\u00a0') + ' FCFA';
  const v = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n)).replace(/\u202f/g, '\u00a0');
  return c === 'USD' ? v + ' $' : v + ' ' + c;
};
/** arrondi d'un prix calculé : 50 FCFA près pour le franc CFA, au cent pour les autres devises */
export const roundPrice = (n: number, c = CUR) => isCfa(c) ? Math.round(n / 50) * 50 : Math.round(n * 100) / 100;
export const dateTime = (s?: string | null) =>
  s ? new Date(s).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—';
export const time = (s?: string | null) =>
  s ? new Date(s).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '—';
export const today = () => new Date().toISOString().slice(0, 10);

// Assurances, accidents, profil de risque
export const RISK_LABEL: Record<string, string> = { A: 'Risque faible', B: 'Risque modéré', C: 'Risque élevé', D: 'Risque très élevé' };
export const SEVERITY_LABEL: Record<string, string> = { minor: 'Mineur', material: 'Dégâts matériels', injury: 'Blessés légers', serious: 'Grave' };
export const FAULT_LABEL: Record<string, string> = { driver: 'Chauffeur responsable', third_party: 'Tiers responsable', shared: 'Responsabilité partagée', unknown: 'À déterminer' };
export const CLAIM_LABEL: Record<string, string> = { none: 'Pas de déclaration', to_declare: 'À déclarer', declared: 'Déclaré', in_review: 'En instruction', accepted: 'Accepté', refused: 'Refusé', paid: 'Indemnisé' };
export const POLICY_KIND: Record<string, string> = { rc: 'Responsabilité civile', tous_risques: 'Tous risques', passagers: 'Passagers transportés', flotte: 'Flotte', autre: 'Autre' };
export const APPROVAL_LABEL: Record<string, string> = { pending: 'À valider', approved: 'Validé', rejected: 'Refusé' };
export const APP_STATUS: Record<string, string> = { draft: 'Brouillon', submitted: 'En vérification', needs_info: 'Complément demandé', approved: 'Validée', rejected: 'Refusée' };
/** Date courte (jour/mois/année) depuis une chaîne « AAAA-MM-JJ », un horodatage ou un objet Date */
export function fmtDate(x: unknown): string {
  if (!x) return '—';
  const s = x instanceof Date ? x.toISOString() : String(x);
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(s) ? s + 'T12:00:00' : s);
  return isNaN(d.getTime()) ? '—' : d.toLocaleDateString('fr-FR');
}
