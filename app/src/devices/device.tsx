import React, { useEffect, useState } from 'react';
import type { Api } from '../shared/api';
import { getApi } from '../shared/api';

/** Démarrage d'un appareil : récupère l'API, demande le jeton une fois, le garde en mémoire locale. */
export function DeviceRoot({ kind, title, demoToken, children }: {
  kind: string; title: string; demoToken?: string;
  children: (ctx: { api: Api; token: string; hello: any; reset: () => void }) => React.ReactNode;
}) {
  const KEY = 'ride-device-token:' + kind;
  const [api, setApi] = useState<Api | null>(null);
  const [token, setToken] = useState<string | null>(() => new URLSearchParams(location.search).get('token') ?? localStorage.getItem(KEY));
  const [hello, setHello] = useState<any | null>(null);
  const [err, setErr] = useState('');
  const [input, setInput] = useState('');
  useEffect(() => { getApi().then(setApi).catch((e) => setErr(e.message)); }, []);
  useEffect(() => {
    if (!api || !token) return;
    api.rpc('device_hello', { p_token: token, p_version: 'web-1.0' })
      .then((h) => { setHello(h); localStorage.setItem(KEY, token); setErr(''); })
      .catch((e) => { setErr(e.message); setToken(null); localStorage.removeItem(KEY); });
  }, [api, token]);
  const reset = () => { localStorage.removeItem(KEY); setToken(null); setHello(null); };
  if (!api) return <div className="dv-boot">Chargement…</div>;
  if (!token || !hello) return (
    <div className="dv-setup">
      <h1>{title}</h1>
      <p>Saisissez le jeton de cet appareil (console de la compagnie › Équipements).</p>
      <form onSubmit={(e) => { e.preventDefault(); setToken(input.trim()); }}>
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Jeton de l’appareil" autoFocus />
        <button>Associer</button>
      </form>
      {err && <p className="dv-err">{err}</p>}
      {api.mode === 'demo' && demoToken && <button className="dv-link" onClick={() => setToken(demoToken)}>Mode démo : utiliser le jeton « {demoToken} »</button>}
    </div>
  );
  return <>{children({ api, token, hello, reset })}</>;
}

export function usePoll<T>(fn: () => Promise<T>, ms: number, deps: any[] = []) {
  const [v, setV] = useState<T | null>(null);
  useEffect(() => {
    let alive = true;
    const run = () => fn().then((x) => alive && setV(x)).catch(() => {});
    run(); const t = setInterval(run, ms);
    return () => { alive = false; clearInterval(t); };
  }, deps);
  return v;
}
