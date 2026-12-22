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

interface Label { t: number; rides: number; walk: number; prev?: { stop: string; leg: Leg } }

export function plan(o: Place, d: Place, net: { stops: NetStop[]; lineStops: NetLineStop[]; lines: NetLine[]; transfers: NetTransfer[] },
                     fares: Fares, opts: { modes?: string[]; allowTaxi?: boolean } = {}): Journey[] {
  const modes = opts.modes ?? ['bus', 'navette', 'metro'];
  const lines = net.lines.filter((l) => modes.includes(l.mode));
  const lineById = new Map(lines.map((l) => [l.id, l]));
  const stopById = new Map(net.stops.map((s) => [s.id, s]));
  const P = (s: NetStop): Place => ({ label: s.name, lat: s.lat, lng: s.lng, stopId: s.id });
  const byLine = new Map<string, NetLineStop[]>();
  for (const ls of net.lineStops) if (lineById.has(ls.line_id) && stopById.has(ls.stop_id)) {
    (byLine.get(ls.line_id) ?? byLine.set(ls.line_id, []).get(ls.line_id)!).push(ls);
  }
  byLine.forEach((v) => v.sort((a, b) => a.seq - b.seq));
  const served = new Set([...byLine.values()].flat().map((x) => x.stop_id));
  const servedStops = net.stops.filter((s) => served.has(s.id));
  const walkLinks = new Map<string, { to: string; min: number }[]>();
  const addWalk = (a: string, b: string, min: number) => (walkLinks.get(a) ?? walkLinks.set(a, []).get(a)!).push({ to: b, min });
  for (const t of net.transfers) if (served.has(t.from_stop_id) && served.has(t.to_stop_id)) addWalk(t.from_stop_id, t.to_stop_id, t.walk_minutes);
  for (const a of servedStops) for (const b of servedStops) if (a.id !== b.id) {
    const k = kmBetween([a.lat, a.lng], [b.lat, b.lng]);
    if (k <= TRANSFER_WALK_KM) addWalk(a.id, b.id, walkMin(k));
  }

  const results: Journey[] = [];
  const oLL: LL = [o.lat, o.lng], dLL: LL = [d.lat, d.lng];
  const directKm = kmBetween(oLL, dLL);

  // Accès et sortie : à pied si possible, sinon en taxi (option multimodale)
  // les arrêts les plus proches, plus l'arrêt le plus proche de chaque ligne (pour ne rater ni une ligne directe ni la navette)
  type AK = 'walk' | 'taxi' | 'bike';
  const access = (pt: LL, kind: AK) => {
    const ok = (k: number) => kind === 'taxi' ? k > 0.6 && k <= MAX_TAXI_ACCESS_KM : kind === 'bike' ? k > 0.7 && k <= 5 : k <= MAX_WALK_ACCESS_KM;
    const cand = servedStops.map((s) => ({ s, k: kmBetween(pt, [s.lat, s.lng]) }))
      .filter((x) => ok(x.k)).sort((a, b) => a.k - b.k);
    const keep = new Map(cand.slice(0, kind === 'walk' ? 6 : 4).map((x) => [x.s.id, x]));
    for (const seq of byLine.values()) {
      const ids = new Set(seq.map((x) => x.stop_id));
      const c = cand.find((x) => ids.has(x.s.id)); if (c) keep.set(c.s.id, c);
    }
    return [...keep.values()];
  };

  const mk = (kind: AK, from: Place, to: Place, k: number): Leg => kind === 'taxi'
    ? { kind: 'taxi', from, to, minutes: taxiMin(k), km: k * DETOUR, price: fares.taxi(k * DETOUR, taxiMin(k)) }
    : kind === 'bike' ? { kind: 'bike', from, to, minutes: bikeMin(k), km: k * DETOUR, price: fares.bike!(k * DETOUR, bikeMin(k)) }
    : { kind: 'walk', from, to, minutes: walkMin(k), km: k * DETOUR, price: 0 };
  const kinds: AK[] = ['walk', ...(opts.allowTaxi === false ? [] : ['taxi' as AK]), ...(fares.bike ? ['bike' as AK] : [])];
  for (const af of kinds) for (const al of kinds) {
    if (af !== 'walk' && al !== 'walk' && af !== al) continue;
    const starts = access(oLL, af), ends = access(dLL, al);
    if (!starts.length || !ends.length) continue;
    // Plus court chemin par nombre de montées (RAPTOR simplifié : 3 montées au plus)
    let best = new Map<string, Label>();
    for (const x of starts) {
      const leg: Leg = mk(af, o, P(x.s), x.k);
      const l: Label = { t: leg.minutes, rides: 0, walk: leg.kind === 'walk' ? leg.minutes : 0, prev: { stop: '@o', leg } };
      if (!best.has(x.s.id) || best.get(x.s.id)!.t > l.t) best.set(x.s.id, l);
    }
    const rounds: Map<string, Label>[] = [new Map(best)];
    for (let r = 1; r <= 3; r++) {
      const next = new Map<string, Label>();
      const prevRound = rounds[r - 1];
      for (const [lid, seq] of byLine) {
        const line = lineById.get(lid)!;
        const wait = Math.min(15, Math.round((line.headway_peak_min ?? 10) / 2));
        for (let i = 0; i < seq.length; i++) {
          const board = prevRound.get(seq[i].stop_id); if (!board) continue;
          for (const dir of [1, -1]) for (let j = i + dir; j >= 0 && j < seq.length; j += dir) {
            const ride = Math.abs(seq[j].minutes - seq[i].minutes);
            const t = board.t + wait + ride;
            const cur = next.get(seq[j].stop_id) ?? best.get(seq[j].stop_id);
            if (cur && cur.t <= t && cur.rides <= r) continue;
            const pass = (dir === 1 ? seq.slice(i, j + 1) : seq.slice(j, i + 1).reverse()).map((x) => P(stopById.get(x.stop_id)!));
            const term = stopById.get((dir === 1 ? seq[seq.length - 1] : seq[0]).stop_id)!;
            const leg: Leg = { kind: 'ride', mode: line.mode, line, from: pass[0], to: pass[pass.length - 1], minutes: ride,
              km: Math.abs(Number(seq[j].km) - Number(seq[i].km)), wait, stops: pass, direction: term.name, price: 0 };
            next.set(seq[j].stop_id, { t, rides: r, walk: board.walk, prev: { stop: seq[i].stop_id, leg } });
          }
        }
      }
      // correspondances à pied après la montée
      for (const [sid, l] of [...next]) for (const w of walkLinks.get(sid) ?? []) {
        const t = l.t + w.min; const cur = next.get(w.to);
        if (!cur || cur.t > t) {
          const a = stopById.get(sid)!, b = stopById.get(w.to)!;
          next.set(w.to, { t, rides: r, walk: l.walk + w.min, prev: { stop: sid, leg: { kind: 'walk', from: P(a), to: P(b), minutes: w.min, km: kmBetween([a.lat, a.lng], [b.lat, b.lng]), price: 0 } } });
        }
      }
      rounds.push(next);
      for (const [k, v] of next) if (!best.has(k) || best.get(k)!.t > v.t) best.set(k, v);
    }
    // Reconstitution : meilleure arrivée pour chaque nombre de montées
    for (let r = 1; r <= 3; r++) {
      const tops: { j: Journey; score: number }[] = [];
      for (const e of ends) {
        const l = rounds[r].get(e.s.id); if (!l) continue;
        const last: Leg = mk(al, P(e.s), d, e.k);
        const legs: Leg[] = [last];
        let cur: string = e.s.id, lab: Label | undefined = l, round = r, guard = 0;
        while (lab?.prev && guard++ < 20) {
          legs.unshift(lab.prev.leg);
          if (lab.prev.stop === '@o') break;
          cur = lab.prev.stop;
          if (lab.prev.leg.kind === 'ride') round--;
          lab = rounds[Math.max(0, round)].get(cur) ?? best.get(cur);
        }
        if (legs[0].kind === 'ride' || (legs[0] as any).from !== o) continue;
        const j = finish(legs, fares, af === 'taxi' || al === 'taxi');
        if (j.transfers + 1 !== r) continue;
        const score = j.minutes + TRANSFER_PENALTY * j.transfers;
        tops.push({ j, score });
      }
      tops.sort((a, b) => a.score - b.score).slice(0, 4).forEach((t) => results.push(t.j));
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
  const multi = [...uniq].filter((j) => rides(j) && j.usesTaxi && taxiShare(j) <= 0.4 && (!taxiDirect || j.price <= taxiDirect.price * 0.7))
    .sort((a, b) => a.minutes - b.minutes)[0];
  if (multi && (!fastest || multi.minutes <= fastest.minutes - 8 || fastest.walkMin > 15)) take(multi, ({ metro: 'Métro', navette: 'Navette' } as Record<string, string>)[(multi.legs.find((l) => l.kind === 'ride') as any)?.mode] ? `${({ metro: 'Métro', navette: 'Navette' } as Record<string, string>)[(multi.legs.find((l) => l.kind === 'ride') as any).mode]} + taxi` : 'Bus + taxi');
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
