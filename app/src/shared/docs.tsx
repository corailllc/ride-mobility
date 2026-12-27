// Pièces justificatives : dépôt (photo prise au téléphone ou fichier) et affichage sécurisé
import React, { useEffect, useState } from 'react';
import { useApp } from './ui';

export function DocField({ label, value, onChange, bucket = 'driver-docs', accept = 'image/*,application/pdf', hint }: {
  label: string; value?: string | null; onChange: (ref: string) => void; bucket?: string; accept?: string; hint?: string;
}) {
  const { api } = useApp();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  return (
    <label className={'docf' + (value ? ' ok' : '')}>
      <span className="docf-ic" aria-hidden="true">{value ? '✓' : '+'}</span>
      <span className="docf-t"><b>{label}</b><small>{busy ? 'Envoi…' : err || (value ? 'Pièce ajoutée · toucher pour remplacer' : hint ?? 'Photo ou PDF, 8 Mo maximum')}</small></span>
      <input type="file" accept={accept} capture={accept.startsWith('image') ? 'environment' : undefined} hidden onChange={async (e) => {
        const f = e.target.files?.[0]; if (!f) return;
        if (f.size > 8e6) { setErr('Fichier trop lourd (8 Mo maximum)'); return; }
        setBusy(true); setErr('');
        try { onChange(api.uploadPrivate ? await api.uploadPrivate(f, bucket) : await api.uploadMedia!(f, bucket)); }
        catch (x: any) { setErr(x.message ?? 'Envoi impossible'); } finally { setBusy(false); }
      }} />
    </label>
  );
}

export function DocView({ refId, label }: { refId?: string | null; label: string }) {
  const { api } = useApp();
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { let on = true; if (refId && api.fileUrl) api.fileUrl(refId).then((u) => on && setUrl(u)).catch(() => {}); return () => { on = false; }; }, [refId]);
  if (!refId) return <div className="docv none"><small>{label}</small><span>Non fourni</span></div>;
  const pdf = /\.pdf($|\?)/i.test(url ?? refId) || (url ?? '').startsWith('data:application/pdf');
  return (
    <a className="docv" href={url ?? undefined} target="_blank" rel="noreferrer" aria-label={'Ouvrir : ' + label}>
      {url && !pdf ? <img src={url} alt={label} /> : <span className="docv-ph">{url ? 'PDF' : 'Pièce fournie'}</span>}
      <small>{label}</small>
    </a>
  );
}
