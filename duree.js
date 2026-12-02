// Rihal — durée des madds et des ghunna, mesurée sur TA voix, à TON rythme (comme Tarteel / Tilawa v2).
// Principe : on ne compare plus le son à celui d'al-Husary (deux voix, deux micros, deux vitesses : trop de fausses
// alertes). On aligne ce que le modèle a entendu sur le texte attendu, on mesure combien de temps dure chaque syllabe,
// et on exprime chaque madd en « temps » (harakat) de TA récitation : ta syllabe courte habituelle sert d'unité.
// Le nombre de temps attendu vient du texte phonétique du modèle, écrit selon la lecture de Hafs telle qu'al-Husary
// l'applique : madd naturel 2, madd joint et séparé 4, madd obligatoire 6, fin de verset 2/4/6, ghunna 2.
// On ne signale un écart que s'il est net ET que l'alignement autour est sûr : dans le doute, on ne dit rien.
import { TOKENS, BLANK_ID } from "./tilawa/recitation/tokens.js";
import { GMAP, NG } from "./voix.js?v=14";

const NV = TOKENS.length;
const VOW = "َُِ";
const MADD = new Set(["ا", "ۥ", "ۦ"]);
const NAS = new Set(["ن", "م", "ں", "۾", "و", "ي"]);
const stem = t => { let b = t; while (b && (VOW.includes(b[b.length - 1]) || b[b.length - 1] === "ۜ")) b = b.slice(0, -1); return b; };
// unité de durée : [type, temps attendus] ou null
export function durOf(tok) {
  const b = stem(tok), v = tok.length > b.length && VOW.includes(tok[b.length]);
  if (!b) return null;
  const c = b[0], n = b.length;
  if (MADD.has(c) && [...b].every(x => x === c)) return n >= 2 ? ["madd", n] : null;
  // ghunna : ن/م doublés et tenus (نننن), ikhfa (ںںں), iqlab (۾۾۾), idgham avec ghunna dans و / ي (وو, يي en fin de mot)
  if (NAS.has(c) && [...b].every(x => x === c)) {
    if ((c === "ں" || c === "۾") && n >= 3 && !v) return ["ghunna", 2];
    if ((c === "ن" || c === "م") && n >= 3) return ["ghunna", 2];
  }
  return null;
}
const isShort = tok => { const b = stem(tok); return b.length === 1 && tok.length === 2 && VOW.includes(tok[1]) && !MADD.has(b); };

// log-probabilités par groupe (les variantes de durée d'une même lettre comptent pour une)
function groupLp(lp, T) {
  const g = new Float32Array(T * NG);
  for (let t = 0; t < T; t++) {
    const o = t * NV, q = t * NG;
    for (let k = 0; k < NG; k++) g[q + k] = -Infinity;
    for (let v = 0; v < NV; v++) { const k = GMAP[v], x = lp[o + v], y = g[q + k]; g[q + k] = y === -Infinity ? x : y > x ? y + Math.log1p(Math.exp(x - y)) : x + Math.log1p(Math.exp(y - x)); }
  }
  return g;
}

// alignement forcé (CTC, Viterbi) du texte attendu sur ce que le modèle a entendu ; début et fin libres
// (il peut commencer au milieu du verset, ou s'arrêter avant la fin). Renvoie, pour chaque unité, ses trames.
export function forceAlign(lp, T, ids, skipCost = 1.5) {
  const N = ids.length, S = 2 * N + 1, g = groupLp(lp, T), GB = GMAP[BLANK_ID];
  const L = new Int32Array(S).fill(GB); for (let k = 0; k < N; k++) L[2 * k + 1] = GMAP[ids[k]];
  const D = new Float32Array(T * S).fill(-Infinity), B = new Int8Array(T * S);
  for (let s = 0; s < S; s++) D[s] = g[L[s]] - skipCost * Math.floor(s / 2);
  for (let t = 1; t < T; t++) {
    const p = (t - 1) * S, q = t * S, r = t * NG;
    for (let s = 0; s < S; s++) {
      let best = D[p + s], b = 0;
      if (s > 0 && D[p + s - 1] > best) { best = D[p + s - 1]; b = 1; }
      if (s > 1 && L[s] !== GB && L[s] !== L[s - 2] && D[p + s - 2] > best) { best = D[p + s - 2]; b = 2; }
      D[q + s] = best + g[r + L[s]]; B[q + s] = b;
    }
  }
  let s = 0, bv = -Infinity; const lt = (T - 1) * S;
  for (let x = 0; x < S; x++) { const v = D[lt + x] - skipCost * Math.floor((S - 1 - x) / 2); if (v > bv) { bv = v; s = x; } }
  const on = new Int32Array(N).fill(-1), end = new Int32Array(N).fill(-1), conf = new Float32Array(N).fill(-Infinity);
  for (let t = T - 1; t >= 0; t--) {
    if (s & 1) { const k = s >> 1; on[k] = t; if (end[k] < 0) end[k] = t; const c = g[t * NG + L[s]]; if (c > conf[k]) conf[k] = c; }
    if (t > 0) s -= B[t * S + s];
  }
  return { on, end, conf };
}

export class Median {
  constructor(n) { this.n = n; this.v = []; }
  push(x) { if (!(x > 0) || !isFinite(x)) return; this.v.push(x); if (this.v.length > this.n) this.v.shift(); }
  get count() { return this.v.length; }
  get value() { if (!this.v.length) return null; const s = this.v.slice().sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
}
export const newRate = () => ({ short: new Median(80), tabii: new Median(40) });

const ANCHOR = Math.log(0.25); // le modèle doit avoir bien entendu la lettre (au moins 25 %) pour qu'on se fie à sa position
// Mesure des durées d'un verset. units = verseUnits(mots phonétiques) ; rate = moyennes de la séance (mises à jour ici).
// Renvoie [{ k (unité), w (mot), kind: "madd"|"ghunna", exp, got, verdict: "ok"|"court"|"long", sure, end (fin de verset) }]
// energy (facultatif) : niveau du son en dB pour chaque trame du modèle (40 ms), pour repérer les vrais silences.
export function measure(lp, T, units, rate, energy) {
  const ids = units.ids, N = ids.length;
  if (N < 3 || T < 10) return { items: [], unit: null };
  const { on, end, conf } = forceAlign(lp, T, ids);
  const tok = k => TOKENS[ids[k]];
  const ok = k => k >= 0 && k < N && on[k] >= 0 && conf[k] >= ANCHOR;
  const nextOn = k => { for (let j = k + 1; j < N; j++) if (on[j] >= 0) return j; return -1; };
  // silence (arrêt, souffle) entre deux trames du modèle : le son correspondant arrive ~5 trames avant la lettre émise
  let floor = null;
  if (energy && energy.length >= T) { const e = Array.from(energy.subarray(0, T)).filter(isFinite).sort((a, b) => a - b); if (e.length > 20) floor = Math.max(e[Math.floor(e.length * 0.1)], e[e.length - 1] - 45); }
  const silentRun = (a, b) => {
    if (floor == null) return null;
    let run = 0, best = 0;
    for (let t = Math.max(0, a); t <= Math.min(T - 1, b); t++) { if (energy[t] < floor + 10) { run++; if (run > best) best = run; } else run = 0; }
    return best;
  };
  // 1) syllabes courtes (consonne + voyelle brève, suivie d'une autre consonne) : l'unité de temps de ce récitant
  const shorts = [];
  for (let k = 0; k + 1 < N; k++) {
    if (!isShort(tok(k)) || durOf(tok(k + 1))) continue;
    if (!ok(k) || !ok(k + 1)) continue;
    const sp = on[k + 1] - on[k];
    if (sp >= 2 && sp <= 14) shorts.push(sp);
  }
  shorts.forEach(x => rate.short.push(x));
  const H1 = rate.short.count >= 6 ? rate.short.value : null;
  if (!H1) return { items: [], unit: null, need: true };
  // une syllabe = consonne + voyelle ; une voyelle brève = 1 temps. Par défaut la consonne compte ~30 % de la syllabe ;
  // si ses madds naturels sont bien tenus (et assez nombreux), on affine avec eux.
  let c = 0.3 * H1, v = 0.7 * H1;
  const H2 = rate.tabii.count >= 4 ? rate.tabii.value : null;
  if (H2 && H2 >= 1.6 * H1 && H2 <= 3.2 * H1) { v = Math.max(0.55 * H1, Math.min(1.1 * H1, (H2 - c) / 2)); }
  const items = [];
  for (let k = 1; k < N; k++) {
    const d = durOf(tok(k)); if (!d) continue;
    const [kind, exp] = d;
    const j = nextOn(k);
    if (!ok(k - 1) || on[k] < 0 || j < 0) continue;
    const span = on[j] - on[k - 1];
    // une pause juste après (souffle, arrêt) allonge la mesure : on ne dira jamais « trop long » dans ce cas
    const sr = silentRun(on[k - 1] - 5, on[j] - 4);
    const pause = sr != null ? sr >= 5 : on[j] - end[k] > 8;
    const anchors = ok(k - 1) && ok(j) && conf[k] >= ANCHOR;
    let got = (span - c) / v;
    if (kind === "ghunna") got -= isShort(tok(k - 1)) ? 1 : 0;
    got = Math.max(0, got);
    const endOfVerse = j >= N - 2; // madd de fin de verset (ʿāriḍ) : seule la dernière consonne suit
    if (kind === "madd" && exp === 2 && !endOfVerse && !pause && anchors) rate.tabii.push(span);
    let verdict = "ok", sure = false;
    if (kind === "ghunna") {
      if (got < 0.8 && anchors) { verdict = "court"; sure = got < 0.5; }
    } else if (endOfVerse) {
      // fin de verset (madd ʿāriḍ) : 2, 4 ou 6 temps sont permis ; on ne signale qu'une voyelle retombée en brève
      if (got < 1.2 && anchors) { verdict = "court"; sure = got < 0.9; }
    } else if (exp <= 2) {
      if (got < 1.25 && anchors) { verdict = "court"; sure = got < 1.0; }
      else if (got > 3.7 && !pause && anchors) { verdict = "long"; sure = got > 4.5; }
    } else if (exp <= 5) {
      if (got < 2.6 && anchors) { verdict = "court"; sure = got < 2.1; }
      else if (got > 7.5 && !pause && anchors) { verdict = "long"; sure = got > 9; }
    } else {
      if (got < 4.0 && anchors) { verdict = "court"; sure = got < 3.2; }
    }
    items.push({ k, w: units.word[k], kind, exp, got: Math.round(got * 2) / 2, raw: +got.toFixed(2), verdict, sure, end: endOfVerse, pause, anchors, tok: tok(k), prev: tok(k - 1) });
  }
  return { items, unit: { H1, v: +v.toFixed(2), c: +c.toFixed(2), short: shorts.length } };
}
