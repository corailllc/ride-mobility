// Calculateur d'itinéraires urbains multimodaux (bus, navette, marche, taxi), à la manière d'un
// « itinéraire porte à porte » SNCF Connect : plusieurs propositions classées (plus rapide, moins de
// correspondances, moins cher, avec taxi pour le premier ou le dernier kilomètre).
// Calcul local sur le réseau publié (arrêts, lignes, correspondances) : marche le même en démo et en production.

export type LL = [number, number];
export interface NetStop { id: string; name: string; lat: number; lng: number }
export interface NetLineStop { line_id: string; seq: number; stop_id: string; minutes: number; km: number }
export interface NetLine { id: string; code: string; name: string; mode: string; color: string; headway_peak_min?: number | null }
export interface NetTransfer { from_stop_id: string; to_stop_id: string; walk_minutes: number }
export interface Place { label: string; lat: number; lng: number; stopId?: string }

export type Leg =
  | { kind: 'walk' | 'taxi' | 'bike'; from: Place; to: Place; minutes: number; km: number; price: number }
  | { kind: 'ride'; mode: string; line: NetLine; from: Place; to: Place; minutes: number; km: number; wait: number;
      stops: Place[]; direction: string; price: number };

export interface Journey { id: string; tag: string; minutes: number; price: number; transfers: number;
  walkMin: number; legs: Leg[]; usesTaxi: boolean }

export interface Fares { bus: number; navette: number; metro?: number; metroKm?: (km: number) => number; window: number; taxi: (km: number, min: number) => number;
  /** vélo / trottinette en libre-service (déverrouillage + minute) ; absent : pas de micromobilité dans la ville */ bike?: (km: number, min: number) => number }

const WALK_KMH = 4.5, DETOUR = 1.3, TAXI_KMH = 22;
const MAX_WALK_ACCESS_KM = 1.2;      // au-delà : on propose le taxi pour rejoindre l'arrêt
const MAX_TAXI_ACCESS_KM = 8;
const TRANSFER_WALK_KM = 0.45;       // arrêts proches : correspondance à pied implicite
const TRANSFER_PENALTY = 4;          // minutes « ressenties » par correspondance

export const kmBetween = (a: LL, b: LL) => {
  const t = Math.PI / 180, h = Math.sin((b[0] - a[0]) * t / 2) ** 2 + Math.cos(a[0] * t) * Math.cos(b[0] * t) * Math.sin((b[1] - a[1]) * t / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
};
const walkMin = (km: number) => Math.max(1, Math.round(km * DETOUR / WALK_KMH * 60));
// En ville ~22 km/h ; au-delà de 8 km, voies rapides ~55 km/h
const taxiMin = (km: number) => { const k = km * DETOUR; return Math.max(3, Math.round(Math.min(k, 8) / TAXI_KMH * 60 + Math.max(0, k - 8) / 55 * 60) + 3); };
const BIKE_KMH = 14;
const bikeMin = (km: number) => Math.max(2, Math.round(km * DETOUR / BIKE_KMH * 60) + 2);

// Étiquette RAPTOR : arrivée au plus tôt, avec un pointeur vers l'étiquette précédente (chemin exact)
interface Label { t: number; rides: number; walk: number; leg: Leg; parent: Label | null; line?: string }

// Réseau prétraité (lignes, arrêts desservis, correspondances à pied) : calculé une fois par jeu de données
interface Net { lineById: Map<string, NetLine>; stopById: Map<string, NetStop>; byLine: Map<string, NetLineStop[]>;
  linesAt: Map<string, string[]>; servedStops: NetStop[]; walkLinks: Map<string, { to: string; min: number }[]> }
let netCache: { key: unknown[]; net: Net } | null = null;
function prepare(src: { stops: NetStop[]; lineStops: NetLineStop[]; lines: NetLine[]; transfers: NetTransfer[] }, modes: string[]): Net {
  const key = [src.stops, src.lineStops, src.lines, src.transfers, modes.join()];
  if (netCache && netCache.key.every((k, i) => k === key[i])) return netCache.net;
  const lines = src.lines.filter((l) => modes.includes(l.mode));
  const lineById = new Map(lines.map((l) => [l.id, l]));
  const stopById = new Map(src.stops.map((s) => [s.id, s]));
  const byLine = new Map<string, NetLineStop[]>();
  for (const ls of src.lineStops) if (lineById.has(ls.line_id) && stopById.has(ls.stop_id)) {
    (byLine.get(ls.line_id) ?? byLine.set(ls.line_id, []).get(ls.line_id)!).push(ls);
  }
  byLine.forEach((v) => v.sort((a, b) => a.seq - b.seq));
  const linesAt = new Map<string, string[]>();
  for (const [lid, seq] of byLine) for (const x of seq) { const a = linesAt.get(x.stop_id) ?? linesAt.set(x.stop_id, []).get(x.stop_id)!; if (!a.includes(lid)) a.push(lid); }
  const servedStops = src.stops.filter((s) => linesAt.has(s.id));
  const walkLinks = new Map<string, { to: string; min: number }[]>();
  const addWalk = (a: string, b: string, min: number) => {
    const l = walkLinks.get(a) ?? walkLinks.set(a, []).get(a)!; const e = l.find((x) => x.to === b);
    if (e) e.min = Math.min(e.min, min); else l.push({ to: b, min });
  };
  for (const t of src.transfers) if (linesAt.has(t.from_stop_id) && linesAt.has(t.to_stop_id)) { addWalk(t.from_stop_id, t.to_stop_id, t.walk_minutes); addWalk(t.to_stop_id, t.from_stop_id, t.walk_minutes); }
  // arrêts proches (≈ 450 m) : correspondance à pied ; tri par latitude pour éviter de tout comparer à tout
  const sorted = [...servedStops].sort((a, b) => a.lat - b.lat);
  const dLat = TRANSFER_WALK_KM / 111;
  for (let i = 0; i < sorted.length; i++) for (let j = i + 1; j < sorted.length && sorted[j].lat - sorted[i].lat <= dLat; j++) {
    const a = sorted[i], b = sorted[j], k = kmBetween([a.lat, a.lng], [b.lat, b.lng]);
    if (k <= TRANSFER_WALK_KM) { addWalk(a.id, b.id, walkMin(k)); addWalk(b.id, a.id, walkMin(k)); }
  }
  const net = { lineById, stopById, byLine, linesAt, servedStops, walkLinks };
  netCache = { key, net };
  return net;
}

export function plan(o: Place, d: Place, src: { stops: NetStop[]; lineStops: NetLineStop[]; lines: NetLine[]; transfers: NetTransfer[] },
                     fares: Fares, opts: { modes?: string[]; allowTaxi?: boolean } = {}): Journey[] {
  const modes = opts.modes ?? ['bus', 'navette', 'metro'];
  const N = prepare(src, modes);
  const { lineById, stopById, byLine, linesAt, servedStops, walkLinks } = N;
  const P = (s: NetStop): Place => ({ label: s.name, lat: s.lat, lng: s.lng, stopId: s.id });
  const results: Journey[] = [];
  const oLL: LL = [o.lat, o.lng], dLL: LL = [d.lat, d.lng];
  const directKm = kmBetween(oLL, dLL);
  const ROUNDS = 4;   // jusqu'à 3 correspondances

  // Accès et sortie : à pied si possible, sinon taxi ou vélo (premier / dernier kilomètre).
  // On garde les arrêts les plus proches et l'arrêt le plus proche de chaque ligne.
  type AK = 'walk' | 'taxi' | 'bike';
  const near = (pt: LL) => servedStops.map((s) => ({ s, k: kmBetween(pt, [s.lat, s.lng]) })).sort((a, b) => a.k - b.k);
  const nearO = near(oLL), nearD = near(dLL);
  const access = (cand: { s: NetStop; k: number }[], kind: AK) => {
    const ok = (k: number) => kind === 'taxi' ? k > 0.6 && k <= MAX_TAXI_ACCESS_KM : kind === 'bike' ? k > 0.7 && k <= 5 : k <= MAX_WALK_ACCESS_KM;
    const c = cand.filter((x) => ok(x.k));
    const keep = new Map(c.slice(0, kind === 'walk' ? 8 : 5).map((x) => [x.s.id, x]));
    const seenLine = new Set<string>();
    for (const x of c) for (const lid of linesAt.get(x.s.id) ?? []) if (!seenLine.has(lid)) { seenLine.add(lid); keep.set(x.s.id, x); }
    return [...keep.values()];
  };
  const mk = (kind: AK, from: Place, to: Place, k: number): Leg => kind === 'taxi'
    ? { kind: 'taxi', from, to, minutes: taxiMin(k), km: k * DETOUR, price: fares.taxi(k * DETOUR, taxiMin(k)) }
    : kind === 'bike' ? { kind: 'bike', from, to, minutes: bikeMin(k), km: k * DETOUR, price: fares.bike!(k * DETOUR, bikeMin(k)) }
    : { kind: 'walk', from, to, minutes: walkMin(k), km: k * DETOUR, price: 0 };
  const kinds: AK[] = ['walk', ...(opts.allowTaxi === false ? [] : ['taxi' as AK]), ...(fares.bike ? ['bike' as AK] : [])];

  for (const af of kinds) for (const al of kinds) {
    if (af !== 'walk' && al !== 'walk') continue;          // taxi ou vélo à un seul bout
    const starts = access(nearO, af), ends = access(nearD, al);
    if (!starts.length || !ends.length) continue;
    const tau = new Map<string, number>();                  // meilleure arrivée, toutes montées confondues
    const rounds: Map<string, Label>[] = [new Map()];
    for (const x of starts) {
      const leg = mk(af, o, P(x.s), x.k);
      const l: Label = { t: leg.minutes, rides: 0, walk: leg.kind === 'walk' ? leg.minutes : 0, leg, parent: null };
      if (!(tau.get(x.s.id)! <= l.t)) { rounds[0].set(x.s.id, l); tau.set(x.s.id, l.t); }
    }
    // borne : on n'explore pas au-delà de l'arrivée déjà trouvée + 20 min
    let bound = Infinity;
    const endK = new Map(ends.map((e) => [e.s.id, e]));
    for (let r = 1; r <= ROUNDS; r++) {
      const prev = rounds[r - 1], cur = new Map<string, Label>();
      // lignes à parcourir : celles qui passent par un arrêt amélioré au tour précédent
      const todo = new Set<string>();
      for (const sid of prev.keys()) for (const lid of linesAt.get(sid) ?? []) todo.add(lid);
      for (const lid of todo) {
        const seq = byLine.get(lid)!, line = lineById.get(lid)!;
        const wait = Math.min(15, Math.round((line.headway_peak_min ?? 10) / 2));
        for (const dir of [1, -1]) {
          let board: { i: number; lab: Label; key: number } | null = null;
          for (let n = 0; n < seq.length; n++) {
            const i = dir === 1 ? n : seq.length - 1 - n;
            const x = seq[i];
            if (board) {
              const ride = Math.abs(x.minutes - seq[board.i].minutes);
              const t = board.lab.t + wait + ride;
              if (t < (tau.get(x.stop_id) ?? Infinity) && t < bound) {
                const a = board.i, pass = (dir === 1 ? seq.slice(a, i + 1) : seq.slice(i, a + 1).reverse()).map((y) => P(stopById.get(y.stop_id)!));
                const term = stopById.get((dir === 1 ? seq[seq.length - 1] : seq[0]).stop_id)!;
                const leg: Leg = { kind: 'ride', mode: line.mode, line, from: pass[0], to: pass[pass.length - 1], minutes: ride,
                  km: Math.abs(Number(x.km) - Number(seq[a].km)), wait, stops: pass, direction: term.name, price: 0 };
                cur.set(x.stop_id, { t, rides: r, walk: board.lab.walk, leg, parent: board.lab, line: lid });
                tau.set(x.stop_id, t);
              }
            }
            // montée possible ici (jamais deux fois de suite sur la même ligne)
            const lab = prev.get(x.stop_id);
            if (lab && lab.line !== lid) {
              const k = lab.t - dir * x.minutes;   // départ « ramené » au terminus : plus petit = meilleur
              if (!board || k < board.key) board = { i, lab, key: k };
            }
          }
        }
      }
      // correspondances à pied depuis les arrêts atteints à ce tour
      for (const [sid, l] of [...cur]) for (const w of walkLinks.get(sid) ?? []) {
        const t = l.t + w.min;
        if (t < (tau.get(w.to) ?? Infinity) && t < bound) {
          const a = stopById.get(sid)!, b = stopById.get(w.to)!;
          cur.set(w.to, { t, rides: r, walk: l.walk + w.min, parent: l, line: undefined,
            leg: { kind: 'walk', from: P(a), to: P(b), minutes: w.min, km: kmBetween([a.lat, a.lng], [b.lat, b.lng]), price: 0 } });
          tau.set(w.to, t);
        }
      }
      rounds.push(cur);
      // trajets complets de ce tour
      const tops: { j: Journey; score: number }[] = [];
      for (const [sid, l] of cur) {
        const e = endK.get(sid); if (!e) continue;
        const legs: Leg[] = [mk(al, P(e.s), d, e.k)];
        for (let x: Label | null = l, g = 0; x && g < 20; x = x.parent, g++) legs.unshift(x.leg);
        const j = finish(legs, fares, af === 'taxi' || al === 'taxi');
        if (j.walkMin > 35) continue;
        tops.push({ j, score: j.minutes + TRANSFER_PENALTY * j.transfers + (j.walkMin > 15 ? (j.walkMin - 15) : 0) });
      }
      tops.sort((a, b) => a.score - b.score).slice(0, 4).forEach((t) => { results.push(t.j); bound = Math.min(bound, t.j.minutes + 25); });
      if (!cur.size) break;
    }
  }
  // Taxi porte à porte
  if (opts.allowTaxi !== false && directKm > 0.3) {
    const k = directKm * DETOUR, m = taxiMin(directKm);
    results.push({ id: 'taxi', tag: '', minutes: m, price: fares.taxi(k, m), transfers: 0, walkMin: 0, usesTaxi: true,
      legs: [{ kind: 'taxi', from: o, to: d, minutes: m, km: k, price: fares.taxi(k, m) }] });
  }
  // Vélo ou trottinette en libre-service, porte à porte
  if (fares.bike && directKm > 0.5 && directKm <= 8) {
    const k = directKm * DETOUR, m = bikeMin(directKm);
    results.push({ id: 'bike', tag: '', minutes: m, price: fares.bike(k, m), transfers: 0, walkMin: 0, usesTaxi: false,
      legs: [{ kind: 'bike', from: o, to: d, minutes: m, km: k, price: fares.bike(k, m) }] });
  }
  // À pied si c'est tout près
  if (directKm <= 1.5) results.push({ id: 'walk', tag: 'À pied', minutes: walkMin(directKm), price: 0, transfers: 0,
    walkMin: walkMin(directKm), usesTaxi: false, legs: [{ kind: 'walk', from: o, to: d, minutes: walkMin(directKm), km: directKm * DETOUR, price: 0 }] });

  // Dédoublonnage et étiquettes façon SNCF
  const seen = new Set<string>(); const uniq: Journey[] = [];
  for (const j of results.sort((a, b) => a.minutes - b.minutes)) {
    const key = j.legs.map((l) => l.kind === 'ride' ? l.line.id + '>' + l.from.stopId + '>' + l.to.stopId : l.kind).join('|');
    if (seen.has(key)) continue; seen.add(key); uniq.push(j);
  }
  // Sélection façon SNCF : d'abord les transports en commun, puis l'option multimodale, puis le taxi
  const rides = (j: Journey) => j.legs.some((l) => l.kind === 'ride');
  const hasNav = (j: Journey) => j.legs.some((l) => l.kind === 'ride' && l.mode === 'navette');
  const hasBike = (j: Journey) => j.legs.some((l) => l.kind === 'bike');
  const pt = uniq.filter((j) => rides(j) && !j.usesTaxi && !hasBike(j));
  const out: Journey[] = [];
  const take = (j: Journey | undefined, t: string) => { if (j && !out.includes(j)) { j.tag = t; out.push(j); } };
  const fastest = [...pt].sort((a, b) => a.minutes - b.minutes)[0];
  take(fastest, 'Le plus rapide');
  take([...pt].sort((a, b) => a.transfers - b.transfers || a.minutes - b.minutes)[0], 'Moins de correspondances');
  take([...pt].sort((a, b) => a.price - b.price || a.minutes - b.minutes).find((j) => !fastest || j.price < fastest.price), 'Le moins cher');
  take([...uniq].filter((j) => hasNav(j)).sort((a, b) => a.minutes - b.minutes)[0], 'Par la navette fluviale');
  take([...pt].filter((j) => j.legs.some((l) => l.kind === 'ride' && l.mode === 'metro')).sort((a, b) => a.minutes - b.minutes)[0], 'Par le métro');
  const taxiDirect = uniq.find((j) => j.id === 'taxi');
  const taxiShare = (j: Journey) => j.legs.filter((l) => l.kind === 'taxi').reduce((s, l) => s + l.minutes, 0) / Math.max(1, j.minutes);
  // multimodal utile : le taxi ne fait que le premier / dernier kilomètre et reste nettement moins cher qu'un taxi direct
  const multi = [...uniq].filter((j) => rides(j) && j.usesTaxi && taxiShare(j) <= 0.5 && (!taxiDirect || j.price <= taxiDirect.price * 0.75))
    .sort((a, b) => a.minutes - b.minutes)[0];
  // taxi + transport en commun : proposé s'il fait gagner du temps, évite une longue marche, ou s'il n'y a rien d'autre
  if (multi && (!fastest || multi.minutes <= fastest.minutes - 6 || (fastest.walkMin > 12 && multi.walkMin <= fastest.walkMin - 6 && multi.transfers <= fastest.transfers))) take(multi, ({ metro: 'Métro', navette: 'Navette' } as Record<string, string>)[(multi.legs.find((l) => l.kind === 'ride') as any)?.mode] ? `${({ metro: 'Métro', navette: 'Navette' } as Record<string, string>)[(multi.legs.find((l) => l.kind === 'ride') as any).mode]} + taxi` : 'Bus + taxi');
  const bm = [...uniq].filter((j) => rides(j) && hasBike(j) && !j.usesTaxi).sort((a, b) => a.minutes - b.minutes)[0];
  const RM: Record<string, string> = { metro: 'métro', navette: 'navette', bus: 'bus' };
  if (bm && (!fastest || bm.minutes <= fastest.minutes - 5)) take(bm, `Vélo + ${RM[(bm.legs.find((l) => l.kind === 'ride') as any).mode] ?? 'transport'}`);
  take(uniq.find((j) => j.id === 'bike'), 'Vélo ou trottinette');
  take(uniq.find((j) => j.id === 'walk'), 'À pied');
  take(uniq.find((j) => j.id === 'taxi'), 'Taxi porte à porte');
  return out;
}

function finish(legs: Leg[], fares: Fares, usesTaxi: boolean): Journey {
  // Tarif : un billet bus couvre les correspondances pendant la franchise ; la navette est payée à part
  let price = 0, windowStart = -1, t = 0;
  for (const l of legs) {
    if (l.kind === 'ride') {
      const boardAt = t + l.wait;
      if (l.mode === 'navette') { l.price = fares.navette; price += fares.navette; }
      else if (l.mode === 'metro') { const f = fares.metroKm ? fares.metroKm(l.km) : fares.metro ?? fares.bus; l.price = f; price += f; }
      else if (windowStart < 0 || boardAt - windowStart > fares.window) { l.price = fares.bus; price += fares.bus; windowStart = boardAt; }
      t += l.wait + l.minutes;
    } else { price += l.price; t += l.minutes; }
  }
  const rides = legs.filter((l) => l.kind === 'ride').length;
  // fusionne les marches consécutives
  const merged: Leg[] = [];
  for (const l of legs) {
    const p = merged[merged.length - 1];
    if (p && p.kind === 'walk' && l.kind === 'walk') merged[merged.length - 1] = { ...p, to: l.to, minutes: p.minutes + l.minutes, km: p.km + l.km };
    else merged.push(l);
  }
  return { id: merged.map((l) => l.kind === 'ride' ? l.line.code : l.kind).join('-'), tag: '', minutes: Math.round(t), price,
    transfers: Math.max(0, rides - 1), walkMin: merged.filter((l) => l.kind === 'walk').reduce((s, l) => s + l.minutes, 0),
    legs: merged.filter((l) => !(l.kind === 'walk' && l.minutes <= 1 && l.km < 0.05)), usesTaxi };
}
