import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export interface MapLine { id: string; color: string; points: [number, number][]; label?: string;
  /** pointillés (marche, taxi) */ dash?: string; weight?: number;
  /** suivre les routes (calcul OSRM dans le navigateur, mis en cache) */ road?: boolean }

// Tracés sur les routes réelles : service OSRM public, calculé dans le navigateur de l'utilisateur et mis en cache.
const ROAD_CACHE = 'ride-road-v1:';
const roadMem = new Map<string, [number, number][] | null>();
async function roadGeometry(pts: [number, number][]): Promise<[number, number][] | null> {
  const key = pts.map((p) => p[0].toFixed(4) + ',' + p[1].toFixed(4)).join(';');
  if (roadMem.has(key)) return roadMem.get(key)!;
  try { const c = localStorage.getItem(ROAD_CACHE + key); if (c) { const v = JSON.parse(c); roadMem.set(key, v); return v; } } catch { /* */ }
  const out: [number, number][] = [];
  try {
    for (let i = 0; i < pts.length - 1; i += 24) {
      const chunk = pts.slice(i, i + 25);
      const url = 'https://router.project-osrm.org/route/v1/driving/' + chunk.map((p) => p[1] + ',' + p[0]).join(';') + '?overview=full&geometries=geojson';
      const r = await fetch(url); if (!r.ok) throw new Error(String(r.status));
      const j = await r.json(); const c = j.routes?.[0]?.geometry?.coordinates as [number, number][] | undefined;
      if (!c) throw new Error('no route');
      out.push(...c.map(([lng, lat]) => [lat, lng] as [number, number]));
    }
    roadMem.set(key, out); try { localStorage.setItem(ROAD_CACHE + key, JSON.stringify(out)); } catch { /* quota */ }
    return out;
  } catch { roadMem.set(key, null); return null; }
}
export interface MapPoint {
  id: string; lat: number; lng: number; label?: string; color?: string;
  kind?: 'stop' | 'hub' | 'vehicle' | 'me' | 'pin' | 'call'; text?: string;
}

/** Carte OpenStreetMap avec lignes et points. onPick : clic sur la carte. */
export function MapView({ center, zoom = 14, lines = [], points = [], onPick, onPoint, height = 360, fit, fitKey, fitTo, fitPadTop = 28 }: {
  center: [number, number]; zoom?: number; lines?: MapLine[]; points?: MapPoint[];
  onPick?: (lat: number, lng: number) => void; onPoint?: (id: string) => void; height?: number | string; fit?: boolean;
  /** recadrer quand cette valeur change (ex. itinéraire choisi) */ fitKey?: string;
  /** marge haute du recadrage, pour une barre posée sur la carte */ fitPadTop?: number;
  /** points sur lesquels cadrer (sinon tout) */ fitTo?: [number, number][];
}) {
  const [roads, setRoads] = useState<Record<string, [number, number][]>>({});
  useEffect(() => {
    let live = true;
    for (const l of lines) if (l.road && l.points.length > 1) {
      const k = l.id + ':' + l.points.length + ':' + l.points[0].join() + l.points[l.points.length - 1].join();
      if (roads[k]) continue;
      roadGeometry(l.points).then((g) => { if (live && g) setRoads((r) => ({ ...r, [k]: g })); });
    }
    return () => { live = false; };
  }, [JSON.stringify(lines.filter((l) => l.road).map((l) => [l.id, l.points.length]))]);
  const roadOf = (l: MapLine) => roads[l.id + ':' + l.points.length + ':' + l.points[0].join() + l.points[l.points.length - 1].join()];
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const pick = useRef(onPick); pick.current = onPick;
  const fitted = useRef<any>(false);

  useEffect(() => {
    if (!el.current || map.current) return;
    const m = L.map(el.current, { zoomControl: true, attributionControl: true, fadeAnimation: false, zoomAnimation: false, markerZoomAnimation: false }).setView(center, zoom);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '© contributeurs OpenStreetMap',
    }).addTo(m);
    m.on('click', (e: L.LeafletMouseEvent) => pick.current?.(e.latlng.lat, e.latlng.lng));
    layer.current = L.layerGroup().addTo(m);
    map.current = m;
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(el.current);
    return () => { ro.disconnect(); m.remove(); map.current = null; };
  }, []);

  useEffect(() => {
    const g = layer.current; if (!g || !map.current) return;
    g.clearLayers();
    for (const l of lines) {
      if (l.points.length < 2) continue;
      const pts = (l.road && roadOf(l)) || l.points;
      const w = l.weight ?? 5;
      if (!l.dash) L.polyline(pts, { color: '#fff', weight: w + 3, opacity: 0.9 }).addTo(g);
      L.polyline(pts, { color: l.color, weight: w, dashArray: l.dash }).bindTooltip(l.label ?? '').addTo(g);
    }
    for (const p of points) {
      const k = p.kind ?? 'stop';
      const html = k === 'vehicle'
        ? `<div class="mk-veh" style="background:${p.color ?? '#274a72'}">${p.text ?? ''}</div>`
        : k === 'call' ? `<div class="mk-call" style="background:${p.color ?? '#2f7fc1'}">${p.text ?? ''}</div>`
        : k === 'me' ? '<div class="mk-me"></div>'
        : k === 'pin' ? `<div class="mk-pin" style="background:${p.color ?? '#d43'}"></div>`
        : `<div class="mk-stop ${k === 'hub' ? 'hub' : ''}" style="border-color:${p.color ?? '#14243a'}"></div>`;
      const size: [number, number] = k === 'call' ? [54, 22] : k === 'vehicle' ? [34, 22] : k === 'hub' ? [16, 16] : k === 'pin' ? [18, 18] : [12, 12];
      const mk = L.marker([p.lat, p.lng], { icon: L.divIcon({ html, className: 'mk', iconSize: size }) }).addTo(g);
      if (p.label) mk.bindTooltip(p.label, { direction: 'top' });
      if (onPoint) mk.on('click', () => onPoint(p.id));
    }
    // recadrage : une fois par fitKey, et de nouveau si le réseau tracé change d'emprise (lignes arrivées après coup,
    // autre ville) ; les véhicules qui bougent ne recadrent jamais la carte pendant qu'on la regarde
    const linePts = fitTo?.length ? fitTo : lines.flatMap((l) => l.points);
    const sig = (fitKey ?? '') + '|' + (linePts.length ? [Math.min(...linePts.map((q) => q[0])), Math.max(...linePts.map((q) => q[0])), Math.min(...linePts.map((q) => q[1])), Math.max(...linePts.map((q) => q[1]))].map((x) => x.toFixed(2)).join(',') : '-');
    if (fit && fitted.current !== sig) {
      const all: [number, number][] = fitTo?.length ? fitTo : [...lines.flatMap((l) => l.points), ...points.map((p) => [p.lat, p.lng] as [number, number])];
      if (all.length > 1) { map.current.fitBounds(L.latLngBounds(all), { paddingTopLeft: [28, fitPadTop], paddingBottomRight: [28, 28], animate: false, maxZoom: 16 }); fitted.current = sig as any; }
    }
  }, [JSON.stringify(lines), JSON.stringify(points), JSON.stringify(roads), fitKey]);

  useEffect(() => { if (!fit && map.current) map.current.setView(center, map.current.getZoom(), { animate: false }); }, [center[0], center[1]]);

  return <div ref={el} className="map" style={{ height }} />;
}
