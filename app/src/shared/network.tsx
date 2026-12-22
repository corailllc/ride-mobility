import React, { useMemo, useState } from 'react';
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
  { key: 'max_amount', label: 'Montant maximum', type: 'number' as const, help: 'Plafond (ex. métro selon la distance)' },
  { key: 'airport_fee', label: 'Supplément aéroport', type: 'number' as const, help: 'Taxi : départ ou arrivée à un aéroport' },
  { key: 'night_pct', label: 'Majoration de nuit (%)', type: 'number' as const, help: 'Taxi : entre l’heure de début et l’heure de fin de nuit' },
  { key: 'night_start', label: 'Début de nuit', help: 'ex. 22:00' }, { key: 'night_end', label: 'Fin de nuit', help: 'ex. 06:00' },
  { key: 'valid_from', label: 'Valable à partir du', type: 'date' as const }, { key: 'valid_to', label: 'Jusqu’au', type: 'date' as const },
  { key: 'status', label: 'Statut', type: 'select' as const, options: STATUS }];
export const fareCols = [
  { key: 'city_name', label: 'Ville' }, { key: 'mode', label: 'Mode', render: (r: any) => MODE_LABEL[r.mode] },
  { key: 'fare_type', label: 'Type', render: (r: any) => FARE_TYPE_LABEL[r.fare_type] },
  { key: 'base_amount', label: 'Base', render: (r: any) => money(r.base_amount, r.currency_code) },
  { key: 'per_km', label: '/ km', render: (r: any) => r.per_km ? money(r.per_km, r.currency_code) : '—' },
  { key: 'min_amount', label: 'Minimum', render: (r: any) => r.min_amount ? money(r.min_amount, r.currency_code) : '—' },
  { key: 'transfer_window_min', label: 'Franchise', render: (r: any) => r.transfer_window_min ? r.transfer_window_min + ' min' : '—' },
  { key: 'airport_fee', label: 'Suppléments', render: (r: any) => [Number(r.airport_fee) ? 'aéroport ' + money(r.airport_fee, r.currency_code) : '', Number(r.night_pct) ? `nuit +${Number(r.night_pct)} %` : ''].filter(Boolean).join(' · ') || '—' },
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


/** Éditeur de tracé : lignes d'une compagnie (line_stops) ou tracés de référence (line_template_stops). */
export function RouteEditor({ line, onClose, template = false }: { line: any; onClose: () => void; template?: boolean }) {
  const T = template ? 'line_template_stops' : 'line_stops';
  const K = template ? 'template_id' : 'line_id';
  const { api } = useApp();
  const act = useAction();
  const stops = useQuery((a) => a.select('stops', { eq: { city_id: line.city_id }, order: 'name' }), [line.city_id]).data;
  const cur = useQuery((a) => a.select(T, { eq: { [K]: line.id }, order: 'seq' }), [line.id]).data;
  const [seq, setSeq] = useState<any[] | null>(null);
  const list = seq ?? cur?.map((s) => ({ stop_id: s.stop_id, km: s.km, minutes: s.minutes })) ?? null;
  const byId = useMemo(() => Object.fromEntries((stops ?? []).map((s) => [s.id, s])), [stops]);
  const set = (i: number, k: string, v: any) => setSeq(list!.map((x, j) => j === i ? { ...x, [k]: v } : x));
  const move = (i: number, d: number) => { const a = [...list!]; const [x] = a.splice(i, 1); a.splice(i + d, 0, x); setSeq(a); };
  const add = (id: string) => {
    if (!id) return;
    const last = list!.at(-1); const s = byId[id]; const p = last && byId[last.stop_id];
    const km = p ? Math.round((Number(last!.km) + dist(p, s)) * 100) / 100 : 0;
    setSeq([...list!, { stop_id: id, km, minutes: p ? Math.round(Number(last!.minutes) + (km - Number(last!.km)) * 2.2) : 0 }]);
  };
  const save = async () => {
    const r = await act(async () => {
      await api.remove(T, { [K]: line.id });
      if (list!.length) await api.insert(T, list!.map((x, i) => ({ [K]: line.id, seq: i, stop_id: x.stop_id, km: Number(x.km), minutes: Number(x.minutes) })));
      return true;
    }, 'Tracé enregistré');
    if (r) onClose();
  };
  const c = stops?.[0];
  return (
    <Modal title={`Tracé · ligne ${line.code}`} onClose={onClose} wide>
      {c && list && <MapView center={[c.lat, c.lng]} height={260} fit
        lines={[{ id: 'l', color: line.color, points: list.map((x) => [byId[x.stop_id]?.lat, byId[x.stop_id]?.lng] as [number, number]).filter((p) => p[0]) }]}
        points={(stops ?? []).map((s) => ({ id: s.id, lat: s.lat, lng: s.lng, label: s.name, kind: list.some((x) => x.stop_id === s.id) ? 'hub' : 'stop', color: line.color }))}
        onPoint={add} />}
      {!list && <p className="muted">Chargement du tracé…</p>}
      <p className="muted" style={{ margin: 0 }}>Cliquez sur un arrêt de la carte ou choisissez-le dans la liste pour l’ajouter en bout de ligne. Les km sont estimés à vol d’oiseau ×1,3 ; corrigez-les si besoin.</p>
      <div className="table-wrap"><table>
        <thead><tr><th>#</th><th>Arrêt</th><th>Km</th><th>Minutes</th><th></th></tr></thead>
        <tbody>{(list ?? []).map((x, i) => (
          <tr key={i}><td>{i + 1}</td><td>{byId[x.stop_id]?.name ?? '…'}</td>
            <td><input type="number" step="0.01" value={x.km} onChange={(e) => set(i, 'km', e.target.value)} style={{ width: 90 }} /></td>
            <td><input type="number" value={x.minutes} onChange={(e) => set(i, 'minutes', e.target.value)} style={{ width: 80 }} /></td>
            <td className="row"><button className="btn sm" disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
              <button className="btn sm" disabled={i === list!.length - 1} onClick={() => move(i, 1)}>↓</button>
              <button className="btn sm danger" onClick={() => setSeq(list!.filter((_, j) => j !== i))}>×</button></td></tr>))}
        </tbody></table></div>
      <div className="row">
        <select onChange={(e) => { add(e.target.value); e.target.value = ''; }} style={{ maxWidth: 320 }} aria-label="Ajouter un arrêt">
          <option value="">+ Ajouter un arrêt…</option>
          {(stops ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <span style={{ flex: 1 }} />
        <button className="btn primary" onClick={save} disabled={!list}>Enregistrer le tracé</button>
      </div>
    </Modal>
  );
}
const dist = (a: any, b: any) => {
  const R = 6371, t = Math.PI / 180;
  const h = Math.sin((b.lat - a.lat) * t / 2) ** 2 + Math.cos(a.lat * t) * Math.cos(b.lat * t) * Math.sin((b.lng - a.lng) * t / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h)) * 1.3;
};


/** Carte d'une ville : lignes des compagnies, ou à défaut les tracés de référence prêts */
export function NetworkMap({ city, height = 360, live = [] as any[] }: { city: any; height?: number; live?: any[] }) {
  const lines = useQuery((a) => a.select('v_lines', { eq: { city_id: city.id } }), [city.id], ['lines']).data ?? [];
  const ls = useQuery((a) => a.select('v_line_stops', { order: 'seq' }), [], ['line_stops']).data ?? [];
  const tpl = useQuery((a) => a.select('v_line_templates', { eq: { city_id: city.id } }), [city.id], ['line_templates']).data ?? [];
  const ts = useQuery((a) => a.select('v_line_template_stops', { order: 'seq' }), [], ['line_template_stops']).data ?? [];
  const stops = useQuery((a) => a.select('stops', { eq: { city_id: city.id } }), [city.id], ['stops']).data ?? [];
  const useTpl = lines.length === 0;
  const src = useTpl ? tpl : lines;
  const pts = useTpl ? ts.filter((s) => s.template_id && tpl.some((t) => t.id === s.template_id)) : ls;
  const key = useTpl ? 'template_id' : 'line_id';
  return (
    <>
      <MapView center={[city.lat, city.lng]} zoom={13} height={height} fit
        fitTo={stops.filter((s: any) => Math.abs(s.lat - city.lat) < 0.13 && Math.abs(s.lng - city.lng) < 0.13).map((s: any) => [s.lat, s.lng] as [number, number])}
        lines={src.map((l: any) => ({ id: l.id, color: l.color, label: (l.mode === 'navette' ? 'Navette ' : l.mode === 'metro' ? 'Métro ' : 'Ligne ') + l.code,
          road: l.mode !== 'navette' && l.mode !== 'metro', weight: l.mode === 'metro' ? 6 : undefined, dash: l.mode === 'navette' ? '8 6' : undefined,
          points: pts.filter((s: any) => s[key] === l.id).map((s: any) => [s.lat, s.lng] as [number, number]) }))}
        points={[...stops.map((s: any) => ({ id: s.id, lat: s.lat, lng: s.lng, label: s.name, kind: (s.is_hub ? 'hub' : 'stop') as any })), ...live]} />
      {useTpl && tpl.length > 0 && <p className="muted" style={{ margin: '8px 0 0' }}>Tracés de référence prêts : ils deviennent les lignes de la compagnie dès qu’elle est rattachée à {city.name}.</p>}
    </>
  );
}
