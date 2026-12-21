import React, { useState } from 'react';
import { useQuery, useApp, useAction, Table, Badge, Modal, Form, opts, enumOpts } from './ui';
import { MapView } from './map';
import { MODES, MODE_LABEL, STATUS_LABEL, FARE_TYPE_LABEL, money } from './labels';

export const STATUS = enumOpts(STATUS_LABEL, ['draft', 'active', 'suspended', 'archived']);
export const MODE_OPTS = enumOpts(MODE_LABEL, MODES);

export function CityPicker({ value, onChange, cities }: { value: string; onChange: (v: string) => void; cities: any[] | null }) {
  return <select value={value} onChange={(e) => onChange(e.target.value)} style={{ width: 'auto', minWidth: 200 }} aria-label="Ville">
    {(cities ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
  </select>;
}

export function StopsPage({ cities, intro }: { cities: any[] | null; intro?: string }) {
  const { api } = useApp();
  const act = useAction();
  const [city, setCity] = useState('');
  const best = [...(cities ?? [])].sort((a, b) => (b.stops_count ?? 0) - (a.stops_count ?? 0))[0];
  const cid = city || best?.id || '';
  const c = cities?.find((x) => x.id === cid);
  const stops = useQuery((a) => cid ? a.select('stops', { eq: { city_id: cid }, order: 'name' }) : Promise.resolve([]), [cid], ['stops']);
  const [edit, setEdit] = useState<any | null>(null);
  const F = [{ key: 'code', label: 'Code', required: true }, { key: 'name', label: 'Nom', required: true },
    { key: 'lat', label: 'Latitude', type: 'number' as const, required: true }, { key: 'lng', label: 'Longitude', type: 'number' as const, required: true },
    { key: 'is_hub', label: 'Pôle d’échange', type: 'checkbox' as const }, { key: 'has_kiosk', label: 'Kiosque', type: 'checkbox' as const },
    { key: 'status', label: 'Statut', type: 'select' as const, options: STATUS },
    { key: 'modes', label: 'Modes desservis', type: 'multi' as const, options: MODE_OPTS }];
  const save = async (v: any) => {
    const r = await act(() => edit.id ? api.update('stops', { id: edit.id }, v) : api.insert('stops', { ...v, city_id: cid }), 'Arrêt enregistré');
    if (r) { setEdit(null); stops.reload(); }
  };
  return (
    <section className="page">
      <header className="page-head"><div><h1>Arrêts</h1><p className="muted">{intro ?? 'Cliquez sur la carte pour créer un arrêt à cet endroit.'}</p></div>
        <div className="row"><CityPicker value={cid} onChange={setCity} cities={cities} />
          <button className="btn primary" onClick={() => setEdit({ lat: c?.lat, lng: c?.lng, status: 'active', modes: ['bus'] })}>+ Ajouter</button></div></header>
      {c && <MapView key={cid} center={[c.lat, c.lng]} zoom={14} height={380} fit
        points={(stops.data ?? []).map((s) => ({ id: s.id, lat: s.lat, lng: s.lng, label: s.name, kind: s.is_hub ? 'hub' : 'stop' }))}
        onPoint={(id) => setEdit(stops.data?.find((s) => s.id === id))}
        onPick={(lat, lng) => setEdit({ lat: +lat.toFixed(6), lng: +lng.toFixed(6), status: 'active', modes: ['bus'] })} />}
      <Table rows={stops.data} onRow={setEdit} cols={[{ key: 'code', label: 'Code' }, { key: 'name', label: 'Nom' },
        { key: 'modes', label: 'Modes', render: (r) => (r.modes ?? []).map((m: string) => MODE_LABEL[m]).join(', ') },
        { key: 'is_hub', label: 'Pôle' }, { key: 'has_kiosk', label: 'Kiosque' }, { key: 'status', label: 'Statut', render: (r) => <Badge v={r.status} /> }]} />
      {edit && <Modal title={edit.id ? 'Modifier l’arrêt' : 'Nouvel arrêt'} onClose={() => setEdit(null)} wide>
        <Form fields={F} initial={edit} onSubmit={save}
          onDelete={edit.id ? async () => { if (confirm('Supprimer cet arrêt ?') && await act(() => api.remove('stops', { id: edit.id }).then(() => 1), 'Supprimé')) { setEdit(null); stops.reload(); } } : undefined} />
      </Modal>}
    </section>
  );
}

export const fareFields = (cities: any[] | null) => [
  { key: 'city_id', label: 'Ville', type: 'select' as const, options: opts(cities), required: true },
  { key: 'mode', label: 'Mode', type: 'select' as const, options: MODE_OPTS, required: true },
  { key: 'fare_type', label: 'Type de tarif', type: 'select' as const, options: enumOpts(FARE_TYPE_LABEL), required: true },
  { key: 'base_amount', label: 'Prix de base / billet', type: 'number' as const, required: true },
  { key: 'per_km', label: 'Prix par km', type: 'number' as const, help: 'Tarif « distance » uniquement' },
  { key: 'per_minute', label: 'Prix par minute', type: 'number' as const },
  { key: 'min_amount', label: 'Montant minimum', type: 'number' as const },
  { key: 'transfer_window_min', label: 'Franchise de correspondance (min)', type: 'number' as const, help: '90 = correspondances gratuites pendant 90 minutes' },
  { key: 'valid_from', label: 'Valable à partir du', type: 'date' as const }, { key: 'valid_to', label: 'Jusqu’au', type: 'date' as const },
  { key: 'status', label: 'Statut', type: 'select' as const, options: STATUS }];
export const fareCols = [
  { key: 'city_name', label: 'Ville' }, { key: 'mode', label: 'Mode', render: (r: any) => MODE_LABEL[r.mode] },
  { key: 'fare_type', label: 'Type', render: (r: any) => FARE_TYPE_LABEL[r.fare_type] },
  { key: 'base_amount', label: 'Base', render: (r: any) => money(r.base_amount, r.currency_code) },
  { key: 'per_km', label: '/ km', render: (r: any) => r.per_km ? money(r.per_km, r.currency_code) : '—' },
  { key: 'min_amount', label: 'Minimum', render: (r: any) => r.min_amount ? money(r.min_amount, r.currency_code) : '—' },
  { key: 'transfer_window_min', label: 'Franchise', render: (r: any) => r.transfer_window_min ? r.transfer_window_min + ' min' : '—' },
  { key: 'status', label: 'Statut', render: (r: any) => <Badge v={r.status} /> }];

export const passFields = (cities: any[] | null) => [
  { key: 'name', label: 'Nom', required: true }, { key: 'city_id', label: 'Ville', type: 'select' as const, options: opts(cities), required: true },
  { key: 'duration_days', label: 'Durée (jours)', type: 'number' as const, required: true },
  { key: 'price', label: 'Prix', type: 'number' as const, required: true },
  { key: 'status', label: 'Statut', type: 'select' as const, options: STATUS },
  { key: 'modes', label: 'Modes inclus', type: 'multi' as const, options: MODE_OPTS }];
export const passCols = [{ key: 'name', label: 'Abonnement' }, { key: 'city_name', label: 'Ville' },
  { key: 'company_name', label: 'Compagnie', render: (r: any) => r.company_name ?? 'Toutes (Corail)' },
  { key: 'duration_days', label: 'Durée', render: (r: any) => r.duration_days + ' j' },
  { key: 'price', label: 'Prix', render: (r: any) => money(r.price, r.currency_code) },
  { key: 'modes', label: 'Modes', render: (r: any) => (r.modes ?? []).map((m: string) => MODE_LABEL[m]).join(', ') },
  { key: 'status', label: 'Statut', render: (r: any) => <Badge v={r.status} /> }];

