import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export interface MapLine { id: string; color: string; points: [number, number][]; label?: string }
export interface MapPoint {
  id: string; lat: number; lng: number; label?: string; color?: string;
  kind?: 'stop' | 'hub' | 'vehicle' | 'me' | 'pin' | 'call'; text?: string;
}

/** Carte OpenStreetMap avec lignes et points. onPick : clic sur la carte. */
export function MapView({ center, zoom = 14, lines = [], points = [], onPick, onPoint, height = 360, fit }: {
  center: [number, number]; zoom?: number; lines?: MapLine[]; points?: MapPoint[];
  onPick?: (lat: number, lng: number) => void; onPoint?: (id: string) => void; height?: number | string; fit?: boolean;
}) {
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const pick = useRef(onPick); pick.current = onPick;
  const fitted = useRef(false);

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
      L.polyline(l.points, { color: '#fff', weight: 8, opacity: 0.9 }).addTo(g);
      L.polyline(l.points, { color: l.color, weight: 5 }).bindTooltip(l.label ?? '').addTo(g);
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
    if (fit && !fitted.current) {
      const all: [number, number][] = [...lines.flatMap((l) => l.points), ...points.map((p) => [p.lat, p.lng] as [number, number])];
      if (all.length > 1) { map.current.fitBounds(L.latLngBounds(all), { padding: [24, 24], animate: false }); fitted.current = true; }
    }
  }, [JSON.stringify(lines), JSON.stringify(points)]);

  useEffect(() => { if (!fit && map.current) map.current.setView(center, map.current.getZoom(), { animate: false }); }, [center[0], center[1]]);

  return <div ref={el} className="map" style={{ height }} />;
}
