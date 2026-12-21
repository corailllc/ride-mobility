export const MODES = ['bus', 'taxi', 'navette', 'train', 'tram', 'scooter'] as const;
export type Mode = (typeof MODES)[number];

export const MODE_LABEL: Record<string, string> = {
  bus: 'Bus', taxi: 'Taxi', navette: 'Navette fluviale', train: 'Train', tram: 'Tram', scooter: 'Scooter',
};
export const MODE_COLOR: Record<string, string> = {
  bus: '#3f9446', taxi: '#2f7fc1', navette: '#d4a017', train: '#274a72', tram: '#5b6fd6', scooter: '#8a5cc7',
};
// Nom du métier dans l'app chauffeur
export const DRIVER_JOB: Record<string, string> = {
  bus: 'Conducteur de bus', taxi: 'Chauffeur de taxi', navette: 'Pilote de navette',
  train: 'Conducteur de train', tram: 'Conducteur de tram', scooter: 'Livreur scooter',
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
};
export const FARE_TYPE_LABEL: Record<string, string> = {
  flat: 'Forfait', distance: 'Distance et durée', zone: 'Par zone',
};
export const ENERGY_LABEL: Record<string, string> = {
  electric: 'Électrique', hybrid: 'Hybride', diesel: 'Diesel', petrol: 'Essence',
};
export const PURPOSE_LABEL: Record<string, string> = {
  ticket: 'Billet', pass: 'Abonnement', ride: 'Course', wallet_topup: 'Recharge',
};

export const money = (n: number | null | undefined, cur = 'XAF') =>
  n == null ? '—' : new Intl.NumberFormat('fr-FR').format(Math.round(Number(n))) + ' ' + (cur === 'XAF' ? 'FCFA' : cur);
export const dateTime = (s?: string | null) =>
  s ? new Date(s).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—';
export const time = (s?: string | null) =>
  s ? new Date(s).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '—';
export const today = () => new Date().toISOString().slice(0, 10);
