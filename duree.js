// Rihal — durée des madds et des ghunna, mesurée sur TA voix, à TON rythme (comme Tarteel / Tilawa v2).
// Principe : on ne compare plus le son à celui d'al-Husary (deux voix, deux micros, deux vitesses : trop de fausses
// alertes). On aligne ce que le modèle a entendu sur le texte attendu, on mesure combien de temps dure chaque syllabe,
// et on exprime chaque madd en « temps » (harakat) de TA récitation : ta syllabe courte habituelle sert d'unité.
// Le nombre de temps attendu vient du texte phonétique du modèle, écrit selon la lecture de Hafs telle qu'al-Husary
// l'applique : madd naturel 2, madd joint et séparé 4, madd obligatoire 6, fin de verset 2/4/6, ghunna 2.
// On ne signale un écart que s'il est net ET que l'alignement autour est sûr : dans le doute, on ne dit rien.
import { TOKENS, BLANK_ID } from "./tilawa/recitation/tokens.js";
import { GMAP, NG } from "./voix.js?v=16";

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
// (il peut commencer au milieu du verset, ou s'arrêter avant la fin). Une lettre (ou un mot) peut aussi manquer au
// milieu : la sauter coûte `gap` ; c'est ce qui permet de repérer un mot oublié ou une hamza non prononcée.
// Renvoie, pour chaque unité, ses trames, la probabilité du modèle à cet endroit, et si elle a été sautée.
export function forceAlign(lp, T, ids, skipCost = 1.5, gap = 5) {
  const N = ids.length, S = 2 * N + 1, g = groupLp(lp, T), GB = GMAP[BLANK_ID];
  const L = new Int32Array(S).fill(GB); for (let k = 0; k < N; k++) L[2 * k + 1] = GMAP[ids[k]];
  const D = new Float32Array(T * S).fill(-Infinity), B = new Int8Array(T * S);
  for (let s = 0; s < S; s++) D[s] = g[L[s]] - skipCost * Math.floor(s / 2);
  const BACK = [0, 1, 2, 2, 3, 3, 4]; // recul en états pour chaque type de transition
  for (let t = 1; t < T; t++) {
    const p = (t - 1) * S, q = t * S, r = t * NG;
    for (let s = 0; s < S; s++) {
      let best = D[p + s], b = 0;
      if (s > 0 && D[p + s - 1] > best) { best = D[p + s - 1]; b = 1; }
      const lab = L[s] !== GB;
      if (s > 1 && lab && L[s] !== L[s - 2] && D[p + s - 2] > best) { best = D[p + s - 2]; b = 2; }
      if (gap > 0) { // une unité sautée
        if (!lab && s > 1 && D[p + s - 2] - gap > best) { best = D[p + s - 2] - gap; b = 3; }
        if (!lab && s > 2 && D[p + s - 3] - gap > best) { best = D[p + s - 3] - gap; b = 4; }
        if (lab && s > 2 && D[p + s - 3] - gap > best) { best = D[p + s - 3] - gap; b = 5; }
        if (lab && s > 3 && L[s] !== L[s - 4] && D[p + s - 4] - gap > best) { best = D[p + s - 4] - gap; b = 6; }
      }
      D[q + s] = best + g[r + L[s]]; B[q + s] = b;
    }
  }
  let s = 0, bv = -Infinity; const lt = (T - 1) * S;
  for (let x = 0; x < S; x++) { const v = D[lt + x] - skipCost * Math.floor((S - 1 - x) / 2); if (v > bv) { bv = v; s = x; } }
  const on = new Int32Array(N).fill(-1), end = new Int32Array(N).fill(-1), conf = new Float32Array(N).fill(-Infinity), skipped = new Uint8Array(N);
  let last = s >> 1, first = 0;
  for (let t = T - 1; t >= 0; t--) {
    if (s & 1) { const k = s >> 1; on[k] = t; if (end[k] < 0) end[k] = t; const c = g[t * NG + L[s]]; if (c > conf[k]) conf[k] = c; }
    if (t > 0) {
      const b = B[t * S + s];
      if (b >= 3) skipped[b <= 4 ? (s >> 1) - 1 : (s - 3) >> 1] = 1;
      s -= BACK[b];
    } else first = s >> 1;
  }
  if (!(s & 1) && s === 2 * first) { /* commence sur un blanc : la première unité récitée est `first` */ }
  // dernière unité récitée : la dernière alignée
  for (let k = N - 1; k >= 0; k--) if (on[k] >= 0) { last = k; break; }
  for (let k = 0; k < N; k++) if (on[k] >= 0) { first = k; break; }
  return { on, end, conf, skipped, first, last, g };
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
export function measure(lp, T, units, rate, energy, al) {
  const ids = units.ids, N = ids.length;
  if (N < 3 || T < 10) return { items: [], unit: null };
  const { on, end, conf } = al || forceAlign(lp, T, ids);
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
      // tanwin ou nûn fondu dans م / ن (idghâm avec ghunna), ikhfâ', iqlâb : le son nasal doit durer ~2 temps.
      // S'il manque (tanwin « avalé », ou prononcé comme une lettre normale), la syllabe retombe à 1 temps.
      const want = VOW.includes(tok(k)[tok(k).length - 1]) ? 3 : 2;
      if (got < 0.65 * want && anchors && !pause) { verdict = "court"; sure = got < 0.5 * want; }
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

// ===== Mots oubliés, mots ajoutés, hamza, idghâm du tanwin : ce que l'alignement révèle =====
// al = forceAlign(...) sur le même verset. On ne regarde que l'intérieur de ce qui a été récité (un verset commencé
// au milieu ou arrêté avant la fin n'est pas un oubli), et toujours avec des « ancres » nettes autour.
const HAMZA = new Set(["ء", "ءَ", "ءُ", "ءِ"]);
const SURE = Math.log(0.5);
function editDist(a, b) {
  let d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) { const n = [i]; for (let j = 1; j <= b.length; j++) n[j] = Math.min(d[j] + 1, n[j - 1] + 1, d[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); d = n; }
  return d[b.length];
}
export function gaps(lp, T, units, al) {
  const ids = units.ids, N = ids.length, out = [];
  if (!al || N < 3) return out;
  const { on, end, conf, skipped, first, last, g } = al, GB = GMAP[BLANK_ID];
  const tok = k => TOKENS[ids[k]], wd = k => units.word[k];
  const solid = k => k >= 0 && k < N && on[k] >= 0 && conf[k] >= SURE;
  const near = (k, dir) => { for (let j = k + dir; j >= 0 && j < N; j += dir) if (!skipped[j]) return j; return -1; };
  // 1) unités sautées (ou à peine entendues) à l'intérieur de la récitation
  const words = new Map();
  for (let k = first + 1; k < last; k++) {
    const miss = skipped[k] === 1, weak = !miss && on[k] >= 0 && conf[k] < Math.log(0.05);
    if (!miss && !weak) continue;
    if (!solid(near(k, -1)) || !solid(near(k, 1))) continue;
    if (!words.has(wd(k))) words.set(wd(k), []);
    words.get(wd(k)).push({ k, miss, weak });
  }
  for (const [w, list] of words) {
    const n = units.word.filter(x => x === w).length, missed = list.filter(x => x.miss).length;
    if (missed === n) { out.push({ w, kind: "mot-oublie", sure: true }); continue; }
    for (const x of list) {
      const t = tok(x.k);
      if (HAMZA.has(t)) out.push({ w, kind: "hamza", expected: t, sure: x.miss || conf[x.k] < Math.log(0.01) });
      else if (x.miss && !durOf(t)) out.push({ w, kind: "lettre-oubliee", expected: t, sure: missed >= 2 });
    }
  }
  // 2) sons entendus que le texte n'explique pas : mot ajouté, ou nûn prononcé au lieu de l'idghâm
  const heard = [];
  for (let t = 0, prev = GB; t < T; t++) {
    let b = 0, bv = -Infinity; const o = t * NV;
    for (let v = 0; v < NV; v++) if (lp[o + v] > bv) { bv = lp[o + v]; b = v; }
    const gr = GMAP[b];
    if (gr !== GB && gr !== prev && bv >= Math.log(0.6)) heard.push({ t, id: b, gr });
    prev = gr;
  }
  const explained = h => { for (let k = 0; k < N; k++) if (on[k] >= 0 && GMAP[ids[k]] === h.gr && h.t >= on[k] - 3 && h.t <= end[k] + 3) return true; return false; };
  const lo = on[first] + 2, hi = on[last] - 2;
  const extra = heard.filter(h => h.t > lo && h.t < hi && !explained(h));
  const runs = [];
  for (const h of extra) { const r = runs[runs.length - 1]; if (r && h.t - r[r.length - 1].t <= 10) r.push(h); else runs.push([h]); }
  for (const r of runs) {
    let kp = -1; for (let k = 0; k < N; k++) if (on[k] >= 0 && on[k] <= r[0].t) kp = k;
    if (kp < 0) continue;
    const R = r.map(h => h.gr);
    // une reprise (il redit les mots d'avant, ou commence le suivant puis se reprend) n'est pas une faute
    const E = ids.map(x => GMAP[x]);
    let rep = false;
    // (n'importe où dans le verset : en mémorisation, on reprend souvent depuis le début du verset)
    for (let a = 0; a < N && !rep; a++) for (const L of [R.length - 1, R.length, R.length + 1]) {
      if (L < 1 || a + L > N) continue;
      if (editDist(R, E.slice(a, a + L)) <= Math.max(0, Math.floor(R.length / 4))) { rep = true; break; }
    }
    if (rep) continue;
    const t0 = TOKENS[r[0].id], nx = kp + 1 < N ? tok(kp + 1) : "", nb = stem(nx);
    const idgham = r.length === 1 && /^[نں]/.test(t0) && nb.length >= 2 && nb[0] === nb[1] && kp + 1 < N && wd(kp + 1) !== wd(kp);
    if (idgham) out.push({ w: wd(kp + 1), kind: "idgham", heard: t0, expected: nx, sure: true });
    else if (r.length >= 2) out.push({ w: wd(kp), kind: "ajout", heard: r.map(h => TOKENS[h.id]).join(""), sure: true });
  }
  return out;
}
