// Borne de commande de taxi chez un partenaire (hôtel, restaurant, clinique) :
// un geste pour commander, puis suivi du taxi (indicatif, véhicule, temps d'approche).
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../devices/devices.css';
import './kiosk.css';
import { DeviceRoot, usePoll } from '../devices/device';
import { AdSlide, useAdRotation } from '../shared/ads';
import '../shared/ads.css';
import { money, time } from '../shared/labels';

const ICON = new URL('../shared/assets/ride-icon.png', import.meta.url).href;

function Kiosk({ api, token, hello, reset }: any) {
  const [n, setN] = useState(1);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [account, setAccount] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  const [msg, setMsg] = useState('');
  const rides = usePoll(() => api.rpc('kiosk_status', { p_token: token }), 4000, [tick]) as any[] | null;
  const { ad } = useAdRotation(api, token, null);
  const order = async () => {
    setBusy(true); setMsg('');
    try {
      await api.rpc('kiosk_order_taxi', { p_token: token, p_passengers: n, p_dropoff_label: null, p_dropoff_lat: null, p_dropoff_lng: null,
        p_guest_name: name || null, p_guest_phone: phone || null, p_on_account: account });
      setName(''); setPhone(''); setN(1); setTick((t) => t + 1);
    } catch (e: any) { setMsg(e.message); }
    setBusy(false);
  };
  const cancel = async (id: string) => { await api.rpc('kiosk_cancel', { p_token: token, p_ride: id }); setTick((t) => t + 1); };
  const label = (r: any) => r.status === 'requested' ? 'Recherche du taxi le plus proche…'
    : r.status === 'accepted' ? `Taxi ${r.call_sign} en route · arrivée dans ${r.eta_min ?? '…'} min`
    : r.status === 'arrived' ? `Votre taxi ${r.call_sign} est devant l’entrée`
    : r.status === 'in_progress' ? 'Course en cours' : r.status === 'completed' ? 'Course terminée' : 'Annulée';
  return (
    <div className="kio">
      <header className="kio-top"><img src={ICON} alt="" /><div><b>RIDE Taxi</b><small>{hello.venue?.name}</small></div>
        <button className="kio-gear" onClick={() => confirm('Dissocier cette borne ?') && reset()} aria-label="Paramètres">⚙</button></header>
      <main className="kio-main">
        <section className="kio-order">
          <h1>Besoin d’un taxi ?</h1>
          <p>Un chauffeur RIDE vient vous chercher à l’entrée de {hello.venue?.name}.</p>
          <div className="kio-pax"><span>Passagers</span>{[1, 2, 3, 4].map((x) => <button key={x} className={n === x ? 'on' : ''} onClick={() => setN(x)}>{x}{x === 4 ? '+' : ''}</button>)}</div>
          <input placeholder="Nom du client (facultatif)" value={name} onChange={(e) => setName(e.target.value)} />
          <input placeholder="Téléphone pour être prévenu (facultatif)" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" />
          <label className="kio-acc"><input type="checkbox" checked={account} onChange={(e) => setAccount(e.target.checked)} /> Facturer en compte à l’établissement</label>
          <button className="kio-go" onClick={order} disabled={busy}>{busy ? '…' : 'Commander un taxi'}</button>
          {msg && <p className="kio-err">{msg}</p>}
          <small>Paiement à bord par TPE Corail Pay (carte, mobile money, QR) ou en compte.</small>
        </section>
        <section className="kio-list">
          <h2>Taxis commandés</h2>
          {!rides?.length && <p className="kio-empty">Aucune commande en cours.</p>}
          {(rides ?? []).map((r) => (
            <div key={r.id} className={'kio-ride s-' + r.status}>
              <div className="kio-call">{r.call_sign ?? '…'}</div>
              <div><b>{label(r)}</b><small>{r.guest_name ? r.guest_name + ' · ' : ''}commandé à {time(r.requested_at)}{r.fleet_number ? ` · ${r.model ?? 'véhicule'} ${r.plate ?? r.fleet_number}` : ''}</small>
                {r.quoted_amount && <small>Prix indicatif dès {money(r.quoted_amount)}</small>}</div>
              {['requested', 'accepted'].includes(r.status) && <button onClick={() => cancel(r.id)}>Annuler</button>}
            </div>))}
        </section>
      </main>
      {ad && <aside className="kio-ad"><AdSlide ad={ad} compact /></aside>}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <DeviceRoot kind="kiosk" title="Borne taxi RIDE" demoToken="demo-borne-hotel">{(c) => <Kiosk {...c} />}</DeviceRoot>,
);
