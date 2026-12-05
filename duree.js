// Rihal — durée des madds et des ghunna, mesurée sur TA voix, à TON rythme (comme Tarteel / Tilawa v2).
// Principe : on ne compare plus le son à celui d'al-Husary (deux voix, deux micros, deux vitesses : trop de fausses
// alertes). On aligne ce que le modèle a entendu sur le texte attendu, on mesure combien de temps dure chaque syllabe,
// et on exprime chaque madd en « temps » (harakat) de TA récitation : ta syllabe courte habituelle sert d'unité.
// Le nombre de temps attendu vient du texte phonétique du modèle, écrit selon la lecture de Hafs telle qu'al-Husary
// l'applique : madd naturel 2, madd joint et séparé 4, madd obligatoire 6, fin de verset 2/4/6, ghunna 2.
// On ne signale un écart que s'il est net ET que l'alignement autour est sûr : dans le doute, on ne dit rien.
import { TOKENS, BLANK_ID } from "./tilawa/recitation/tokens.js";
import { GMAP, NG } from "./voix.js?v=20";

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
const FAINT = Math.log(0.02); // seuil « entendu faiblement »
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
// word (facultatif) : le mot de chaque unité. On peut alors sauter d'un coup 1 à 4 mots entiers (passage oublié) : sans
// cela, sauter n unités prend n trames, et un passage sauté sans pause s'aligne de travers.
// Renvoie, pour chaque unité, ses trames, la probabilité du modèle à cet endroit, et si elle a été sautée.
export function forceAlign(lp, T, ids, skipCost = 1.5, gap = 5, word = null) {
  const N = ids.length, S = 2 * N + 1, g = groupLp(lp, T), GB = GMAP[BLANK_ID];
  const L = new Int32Array(S).fill(GB); for (let k = 0; k < N; k++) L[2 * k + 1] = GMAP[ids[k]];
  const D = new Float32Array(T * S).fill(-Infinity), B = new Int8Array(T * S);
  for (let s = 0; s < S; s++) D[s] = g[L[s]] - skipCost * Math.floor(s / 2);
  const BACK = [0, 1, 2, 2, 3, 3, 4]; // recul en états pour chaque type de transition
  // sauts de mots entiers : vers la 1re unité d'un mot, depuis juste avant le mot 1 à 4 mots plus tôt ([état, 1re unité sautée])
  const J = new Array(S).fill(null);
  if (word && gap > 0) {
    const firstOf = new Map();
    for (let k = 0; k < N; k++) if (k === 0 || word[k] !== word[k - 1]) firstOf.set(word[k], k);
    for (let k = 1; k < N; k++) {
      if (word[k] === word[k - 1]) continue;
      const s = 2 * k + 1, list = [];
      for (let d = 1; d <= 4; d++) {
        const kk = firstOf.get(word[k] - d); if (kk == null) break;
        list.push([2 * kk, kk]);
        if (kk >= 1 && L[s] !== L[2 * kk - 1]) list.push([2 * kk - 1, kk]);
      }
      if (list.length) J[s] = list;
    }
  }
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
        const js = J[s];
        if (js) for (let i = 0; i < js.length; i++) { const [src, kk] = js[i], v = D[p + src] - gap * ((s >> 1) - kk); if (v > best) { best = v; b = 7 + i; } }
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
      if (b >= 7) { const [src, kk] = J[s][b - 7]; for (let u = kk; u < s >> 1; u++) skipped[u] = 1; s = src; }
      else {
        if (b >= 3) skipped[b <= 4 ? (s >> 1) - 1 : (s - 3) >> 1] = 1;
        s -= BACK[b];
      }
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
export const newRate = () => ({ short: new Median(80), tabii: new Median(40), tempo: new Median(60) });

const ANCHOR = Math.log(0.25); // le modèle doit avoir bien entendu la lettre (au moins 25 %) pour qu'on se fie à sa position
// Mesure des durées d'un verset. units = verseUnits(mots phonétiques) ; rate = moyennes de la séance (mises à jour ici).
// Renvoie [{ k (unité), w (mot), kind: "madd"|"ghunna", exp, got, verdict: "ok"|"court"|"long", sure, end (fin de verset) }]
// energy (facultatif) : niveau du son en dB pour chaque trame du modèle (40 ms), pour repérer les vrais silences.
// ref (facultatif) : signature du récitateur de référence pour ce verset (refStats) : chaque durée est aussi comparée à la
// sienne, ramenée à ton rythme (ratio = toi / lui). On ajoute alors deux mesures qu'on ne peut juger qu'avec lui :
// chadda trop brève (lettre doublée) et voyelle courte allongée.
// level : exigence (1 normal, 2 exigeant, 3 très exigeant) : les seuils se resserrent un peu.
export function measure(lp, T, units, rate, energy, al, ref, level = 1) {
  const K = level >= 3 ? 1.15 : level >= 2 ? 1.07 : 1; // « trop court » si en dessous de seuil × K, « trop long » au-dessus de seuil ÷ K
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
  // ton rythme par rapport au récitateur : médiane des syllabes courtes (toi / lui), sur ce verset
  const R = ref && ref.ok && ref.n === N ? ref : null;
  let RT = null;
  if (R) {
    const rs = [];
    for (let k = 0; k + 1 < N; k++) {
      if (!isShort(tok(k)) || durOf(tok(k + 1)) || !ok(k) || !ok(k + 1) || R.on[k] < 0 || R.on[k + 1] < 0) continue;
      const u = on[k + 1] - on[k], r = R.on[k + 1] - R.on[k];
      if (u >= 1 && r >= 1 && u <= 20 && r <= 20) rs.push(u / r);
    }
    // (verset court : ton rythme habituel par rapport à lui, appris sur les versets d'avant)
    if (rate.tempo) rs.forEach(x => rate.tempo.push(x));
    if (rs.length >= 5) { rs.sort((a, b) => a - b); RT = rs[rs.length >> 1]; }
    else if (rate.tempo && rate.tempo.count >= 6) RT = rate.tempo.value;
    if (RT != null) RT = Math.min(3, Math.max(0.33, RT));
  }
  const refSpan = (k0, j) => R && RT && R.on[k0] >= 0 && R.on[j] >= 0 && R.on[j] > R.on[k0] ? R.on[j] - R.on[k0] : null;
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
    const want = VOW.includes(tok(k)[tok(k).length - 1]) ? 3 : 2; // (ghunna : temps attendus, voyelle comprise)
    if (kind === "ghunna") {
      // tanwin ou nûn fondu dans م / ن (idghâm avec ghunna), ikhfâ', iqlâb : le son nasal doit durer ~2 temps.
      // S'il manque (tanwin « avalé », ou prononcé comme une lettre normale), la syllabe retombe à 1 temps.
      if (got < 0.65 * K * want && anchors && !pause) { verdict = "court"; sure = got < 0.5 * K * want; }
    } else if (endOfVerse) {
      // fin de verset (madd ʿāriḍ) : 2, 4 ou 6 temps sont permis ; on ne signale qu'une voyelle retombée en brève
      if (got < 1.2 * K && anchors) { verdict = "court"; sure = got < 0.9 * K; }
    } else if (exp <= 2) {
      if (got < 1.25 * K && anchors) { verdict = "court"; sure = got < 1.0 * K; }
      else if (got > 3.7 / K && !pause && anchors) { verdict = "long"; sure = got > 4.5 / K; }
    } else if (exp <= 5) {
      // (trop long : on ne le relève pas — de grands récitateurs tiennent le madd lié ou séparé 6 temps et plus)
      if (got < 2.6 * K && anchors) { verdict = "court"; sure = got < 2.1 * K; }
    } else {
      if (got < 4.0 * K && anchors) { verdict = "court"; sure = got < 3.2 * K; }
    }
    // comparaison au récitateur (même madd, à ton rythme) : elle confirme, corrige ou ajoute un verdict
    let ratio = null, refGot = null;
    const rS = refSpan(k - 1, j);
    if (rS) {
      ratio = span / (RT * rS);
      refGot = Math.max(0, (RT * rS - c) / v - (kind === "ghunna" && isShort(tok(k - 1)) ? 1 : 0));
      if (anchors && !endOfVerse) {
        const rv = kind === "ghunna" ? (ratio < 0.55 * K && !pause ? "court" : "ok")
          : exp <= 2 ? (ratio < 0.6 * Math.min(K, 1.1) ? "court" : ratio > 1.9 / K && !pause ? "long" : "ok") // (madd naturel : mesure bruitée)
          : (ratio < 0.65 * K ? "court" : "ok");
        const strong = ratio < 0.5 * K || (ratio > 2.2 / K && !pause);
        if (rv === verdict) { if (rv !== "ok") sure = true; }
        else if (rv !== "ok" && strong) { verdict = rv; sure = true; }
        // la mesure seule crie à l'erreur et le récitateur, à ton rythme, dit que c'est juste : on ne garde que les
        // écarts énormes (madd presque avalé)
        else if (verdict !== "ok") {
          const extreme = verdict === "court" && (kind === "ghunna" ? got < 0.4 * want : exp <= 2 ? got < 0.9 : got < 1.8);
          if (!extreme || (ratio >= 0.8 && ratio <= 1.25)) { verdict = "ok"; sure = false; }
        }
      }
    }
    items.push({ k, w: units.word[k], kind, exp, got: Math.round(got * 2) / 2, raw: +got.toFixed(2), verdict, sure, end: endOfVerse, pause, anchors, tok: tok(k), prev: tok(k - 1), ...(ratio != null ? { ratio: +ratio.toFixed(2), refGot: Math.round(refGot * 2) / 2 } : {}) });
  }
  // avec le récitateur seulement : chadda trop brève, voyelle courte allongée (« lakum » dit « lakoum »)
  if (RT) for (let k = 1; k < N - 2; k++) {
    const t = tok(k), b = stem(t), j = nextOn(k);
    if (j < 0 || j >= N - 1 || on[k] < 0 || !ok(k - 1) || !ok(j)) continue;
    const gem = b.length === 2 && b[0] === b[1] && !MADD.has(b[0]) && !NAS.has(b[0]);
    const shortV = !gem && isShort(t) && !durOf(tok(j)) && isShort(tok(j)) || false;
    if (!gem && !shortV) continue;
    const sr = silentRun(on[k - 1] - 5, on[j] - 4), pause = sr != null ? sr >= 5 : on[j] - end[k] > 8;
    if (pause) continue;
    const u = gem ? on[j] - on[k - 1] : on[j] - on[k], rS = gem ? refSpan(k - 1, j) : refSpan(k, j);
    if (!rS || u < 1) continue;
    const ratio = u / (RT * rS);
    if (gem && ratio < 0.55 * K) items.push({ k, w: units.word[k], kind: "chadda", exp: null, got: null, verdict: "court", sure: true, ratio: +ratio.toFixed(2), tok: t, prev: tok(k - 1) });
    else if (shortV && ratio > 2.4 / K && (on[j] - on[k]) >= 6) items.push({ k, w: units.word[k], kind: "allonge", exp: 1, got: Math.round(ratio * 2) / 2, verdict: "long", sure: true, ratio: +ratio.toFixed(2), tok: t, prev: tok(k - 1) });
  }
  return { items, unit: { H1, v: +v.toFixed(2), c: +c.toFixed(2), short: shorts.length, tempo: RT ? +RT.toFixed(2) : null } };
}


// ===== Mots oubliés, mots ajoutés, hamza, idghâm du tanwin : ce que l'alignement révèle =====
// al = forceAlign(...) sur le même verset. On regarde l'intérieur de ce qui a été récité (un verset commencé au milieu ou
// arrêté avant la fin n'est pas un oubli), toujours avec des « ancres » nettes autour. Quand on SAIT que le verset a été
// récité en entier dans la suite des autres (opts.needStart : le verset d'avant vient d'être fini ; opts.needEnd : il
// enchaîne sur le suivant), le début et la fin manquants ou changés comptent aussi (fin d'un verset qui ressemble…).
// opts.text : les mots en écriture du mushaf (hamzat wasl, tanwin) ; opts.energy : niveau du son par trame (arrêts).
const HAMZA = new Set(["ء", "ءَ", "ءُ", "ءِ"]);
// lettres qui se ressemblent, et sons qu'on confond souvent quand on parle français (ر dit « r » français ≈ غ,
// ه qui ne s'entend pas ≈ simple attaque ء, ث/ت, ذ/د)
// (seuil : avance du modèle, en log, pour la lettre entendue ; plus prudent pour les paires ajoutées)
const TWINS = [[["ح", "ه", "خ"], 1.0], [["ع", "ء"], 1.0], [["ع", "ح"], 1.0], [["ص", "س"], 1.0], [["ض", "د", "ظ"], 1.0], [["ط", "ت"], 1.0], [["ق", "ك"], 1.0], [["ذ", "ز", "ظ"], 1.0], [["ث", "س"], 1.0], [["غ", "خ"], 1.0],
  [["ه", "ء"], 1.5], [["ث", "ت"], 1.5], [["ذ", "د"], 1.5], [["ر", "غ"], 1.5]];
const THROAT = new Set(["ع", "ح", "ه", "خ", "غ"]);                 // lettres de la gorge, souvent avalées
const PREFIX = new Set(["وَ", "فَ", "بِ", "لِ", "كَ", "لَ", "سَ"]);    // petits mots collés au début d'un mot (liaison)
const SUN = new Set("تثدذرزسشصضطظلن");                               // lettres solaires (lâm de l'article non prononcé)
const QALQ = new Set("قطبجد");
const TID = new Map(); TOKENS.forEach((t, i) => { if (i !== BLANK_ID) TID.set(t, i); });
const SURE = Math.log(0.5);
// comparaison au récitateur : chez lui, la lettre attendue doit l'emporter d'au moins 2,5 (log) sur toute autre ;
// chez toi, une autre lettre doit l'emporter (avance en log, selon le genre d'écart : les lettres jumelles, que l'on
// confond souvent, d'au moins 0,45 ; une voyelle, une chadda, un nûn d'au moins 0,6 ; toute autre lettre d'au moins 0,8),
// et l'écart entre vous deux faire au moins 4
const REF_SURE = -25, REF_GAP = 4, REF_USER = { twin: 0.45, voyelle: 0.6, chadda: 0.6, nun: 0.6, lettre: 0.8 };
// avance (log) du meilleur autre son sur la lettre attendue, à l'endroit où l'alignement la place
// (sans le blanc ni les lettres voisines du texte, que le modèle entend juste avant ou juste après)
function unitMargin(lp, g, T, ids, k, a, b) {
  const N = ids.length, ge = GMAP[ids[k]];
  const gp = k > 0 ? GMAP[ids[k - 1]] : -1, gn = k + 1 < N ? GMAP[ids[k + 1]] : -1;
  let ue = -Infinity, uc = -Infinity, uid = -1;
  for (let f = Math.max(0, a - 1); f <= Math.min(T - 1, b + 1); f++) {
    const o = f * NV; if (g[f * NG + ge] > ue) ue = g[f * NG + ge];
    for (let v = 0; v < NV; v++) {
      if (v === BLANK_ID) continue; const gv = GMAP[v];
      if (gv === ge || gv === gp || gv === gn) continue;
      if (lp[o + v] > uc) { uc = lp[o + v]; uid = v; }
    }
  }
  return uid < 0 || !isFinite(ue) ? null : { mgn: uc - ue, id: uid };
}
// signature du récitateur de référence sur un verset : où tombe chaque lettre (trames de 40 ms) et à quel point le
// modèle l'entend nettement chez lui (avance de la lettre sur tout autre son, ×10, bornée). Petite : se garde en cache.
export function refStats(lp, T, units) {
  const ids = units.ids, N = ids.length;
  if (N < 3 || T < 10) return { ok: false, n: N };
  const al = forceAlign(lp, T, ids, 1.5, 5, units.word);
  const on = new Int16Array(N).fill(-1), mgn = new Int8Array(N);
  let got = 0;
  for (let k = 0; k < N; k++) {
    if (al.on[k] < 0 || al.skipped[k] || al.conf[k] < ANCHOR) continue;
    on[k] = al.on[k]; got++;
    const m = unitMargin(lp, al.g, T, ids, k, al.on[k], al.end[k]);
    mgn[k] = m ? Math.max(-120, Math.min(120, Math.round(m.mgn * 10))) : 0;
  }
  return { ok: got >= 0.8 * N, n: N, T, on: Array.from(on), mgn: Array.from(mgn), cover: +(got / N).toFixed(2) };
}
function editDist(a, b) {
  let d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) { const n = [i]; for (let j = 1; j <= b.length; j++) n[j] = Math.min(d[j] + 1, n[j - 1] + 1, d[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); d = n; }
  return d[b.length];
}
// plus longue suite de trames silencieuses dans [a, b] : { n, a, b } (énergie en dB par trame du modèle)
function silences(energy, T) {
  if (!energy || energy.length < T) return null;
  const e = Array.from(energy.subarray(0, T)).filter(isFinite).sort((x, y) => x - y);
  if (e.length < 20) return null;
  // silence = près du bruit de fond ET bien au-dessous de la voix (une consonne douce ou une ghunna n'en est pas un)
  const floor = Math.max(e[Math.floor(e.length * 0.05)], e[e.length - 1] - 45), voice = e[Math.floor(e.length * 0.9)];
  const thr = Math.min(floor + 10, voice - 25);
  return (a, b) => {
    let run = 0, best = { n: 0, a: -1, b: -1 };
    for (let t = Math.max(0, a); t <= Math.min(T - 1, b); t++) {
      if (energy[t] < thr) { run++; if (run > best.n) best = { n: run, a: t - run + 1, b: t }; } else run = 0;
    }
    return best;
  };
}
export function gaps(lp, T, units, al, opts = {}) {
  const ids = units.ids, N = ids.length, out = [];
  if (!al || N < 3) return out;
  const { text = null, energy = null, ref = null, level = 1 } = opts;
  let { needStart = false, needEnd = false } = opts;
  // la fenêtre d'analyse commence (ou finit) en pleine voix : elle a été coupée au mauvais endroit, on ne juge ni le
  // début ni la fin du verset (sinon : « début oublié » ou « fin oubliée » alors que tout a été dit)
  if (energy && T > 20) {
    const sorted = Array.from(energy).filter(e => e === e).sort((x, y) => x - y);
    if (sorted.length > 10) {
      const lo = sorted[Math.floor(sorted.length * 0.05)], hi = sorted[Math.floor(sorted.length * 0.9)];
      const loud = (a, b) => { let n = 0, m = 0; for (let t = a; t < b; t++) if (energy[t] === energy[t]) { m++; if (energy[t] > lo + 0.6 * (hi - lo)) n++; } return m && n / m > 0.6; };
      if (hi - lo > 15 && loud(0, 3)) needStart = false;
      if (hi - lo > 15 && loud(T - 3, T)) needEnd = false;
    }
  }
  const SC = level >= 3 ? 0.72 : level >= 2 ? 0.86 : 1; // exigence : avance demandée au son entendu, × SC
  const { on, end, conf, skipped, first, last, g } = al, GB = GMAP[BLANK_ID];
  const tok = k => TOKENS[ids[k]], wd = k => units.word[k];
  const solid = k => k >= 0 && k < N && on[k] >= 0 && conf[k] >= SURE;
  const near = (k, dir) => { for (let j = k + dir; j >= 0 && j < N; j += dir) if (!skipped[j]) return j; return -1; };
  const wStart = k => k === 0 || wd(k - 1) !== wd(k), wEnd = k => k === N - 1 || wd(k + 1) !== wd(k);
  const txt = w => (text && text[w]) || "";
  const nUnits = w => units.word.filter(x => x === w).length;
  const join = ks => ks.map(tok).join("");
  // des lettres « oubliées » que le modèle entend quand même faiblement, dans l'ordre, là où elles devraient être :
  // elles ont été dites (mal articulées, voix déformée, micro) — ce n'est pas un oubli. Il faut aussi la place de les dire.
  const faint = (k0, k1, t0, t1) => {
    if (k1 <= k0) return false;
    t0 = Math.max(0, t0); t1 = Math.min(T, t1);
    if (t1 - t0 < Math.max(4, 1.2 * (k1 - k0))) return false;
    let t = t0, n = 0;
    for (let k = k0; k < k1; k++) {
      const q = GMAP[ids[k]];
      for (let u = t; u < t1; u++) if (g[u * NG + q] >= FAINT) { n++; t = u + 1; break; }
    }
    return n >= Math.max(1, Math.ceil(0.75 * (k1 - k0)));
  };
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
    const n = nUnits(w), missed = list.filter(x => x.miss).length;
    if (missed === n) {
      const ka = near(list[0].k, -1), kb = near(list[list.length - 1].k, 1);
      if (!(ka >= 0 && kb >= 0 && faint(list[0].k, list[list.length - 1].k + 1, end[ka] + 1, on[kb]))) out.push({ w, kind: "mot-oublie", sure: true });
      continue;
    }
    for (const x of list) {
      const t = tok(x.k), b = stem(t);
      if (HAMZA.has(t)) { out.push({ w, kind: "hamza", expected: t, sure: x.miss || conf[x.k] < Math.log(0.01) }); continue; }
      if (!x.miss || durOf(t)) continue;
      // une seule lettre manquante n'est sûre que si elle s'entend d'habitude très bien : le petit mot collé au début
      // (وَ، فَ، بِ…), une lettre de la gorge (ع ح ه…), le nûn du tanwin en fin de mot
      const start = wStart(x.k) && !wEnd(x.k) && PREFIX.has(t), throat = THROAT.has(b[0]);
      const nun = b === "ن" && t === "ن" && wEnd(x.k) && x.k > 0 && VOW.includes(tok(x.k - 1).slice(-1));
      out.push({ w, kind: "lettre-oubliee", expected: t, sure: missed >= 2 || start || throat || nun, ...(start ? { start: true } : {}), ...(throat ? { throat: true } : {}), ...(nun ? { nun: true, tanwin: /[ً-ࣰٍ-ࣲ]/.test(txt(w)) } : {}) });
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
  let sil = silences(energy, T);
  if (sil && sil(0, T - 1).n < 6) sil = null; // aucun vrai silence dans l'enregistrement (bruit) : arrêts non jugés
  const lo = on[first] + 2, hi = on[last] - 2;
  const extra = heard.filter(h => h.t > lo && h.t < hi && !explained(h));
  const runs = [], reps = [];
  for (const h of extra) { const r = runs[runs.length - 1]; if (r && h.t - r[r.length - 1].t <= 10) r.push(h); else runs.push([h]); }
  const dropOmit = new Set(); // unités déjà expliquées par un mot changé
  for (const r of runs) {
    let kp = -1; for (let k = 0; k < N; k++) if (on[k] >= 0 && on[k] <= r[0].t) kp = k;
    if (kp < 0) continue;
    const R = r.map(h => h.gr), heardTxt = r.map(h => TOKENS[h.id]).join("");
    // des sons en plus là où des lettres du texte manquent : c'est un mot (ou une syllabe) changé
    const miss = []; for (let k = kp + 1; k < N && k <= last && (skipped[k] || (on[k] >= 0 && conf[k] < Math.log(0.05))); k++) miss.push(k);
    for (let k = kp; k >= first && (skipped[k] || (on[k] >= 0 && conf[k] < Math.log(0.05))); k--) miss.unshift(k);
    if (miss.length) {
      miss.forEach(k => dropOmit.add(k));
      // ce qu'il a dit à la place : les sons en plus, et ceux posés sur les lettres attendues mais pas reconnues
      const ons = miss.map(k => on[k]).filter(x => x >= 0), t0 = Math.min(r[0].t, ...ons) - 3, t1 = r[r.length - 1].t;
      const sure0 = k => on[k] >= 0 && conf[k] >= Math.log(0.3);
      const said = heard.filter(h => h.t >= t0 && h.t <= t1 && !ids.some((x, k) => sure0(k) && GMAP[x] === h.gr && h.t >= on[k] - 3 && h.t <= end[k] + 3));
      out.push({ w: wd(miss[0]), kind: "change", heard: (said.length ? said : r).map(h => TOKENS[h.id]).join(""), expected: miss.map(tok).join(""), sure: true });
      continue;
    }
    // une reprise (il redit les mots d'avant, ou commence le suivant puis se reprend) n'est pas une faute
    // (n'importe où dans le verset : en mémorisation, on reprend souvent depuis le début du verset)
    const E = ids.map(x => GMAP[x]);
    let rep = null;
    for (let a = 0; a < N; a++) for (const L of [R.length - 1, R.length, R.length + 1]) {
      if (L < 1 || a + L > N) continue;
      if (editDist(R, E.slice(a, a + L)) > Math.max(0, Math.floor(R.length / 4))) continue;
      let sk = 0; for (let k = a; k < a + L; k++) if (skipped[k]) sk++;
      if (!rep || sk > rep.sk) rep = { a, L, sk };
    }
    // … sauf si ces mots-là n'ont pas été dits à leur place : il les a dits ailleurs (ordre inversé, comme 2:58 / 7:161)
    if (rep && R.length >= 4 && rep.sk >= Math.max(3, 0.6 * rep.L)) {
      const ws = []; for (let k = rep.a; k < rep.a + rep.L; k++) { dropOmit.add(k); if (!ws.includes(wd(k)) && 2 * units.word.filter((x, j) => x === wd(k) && skipped[j]).length >= nUnits(wd(k))) ws.push(wd(k)); }
      if (!ws.length) ws.push(wd(rep.a));
      const nxt = kp + 1 < N ? wd(kp + 1) : -1;
      out.push({ w: ws[0], kind: "ordre", heard: heardTxt, words: ws, before: nxt, sure: true });
      continue;
    }
    if (rep) { reps.push([r[0].t, r[r.length - 1].t]); continue; }
    const t0 = TOKENS[r[0].id], nx = kp + 1 < N ? tok(kp + 1) : "", nb = stem(nx);
    const doubled = nb.length >= 2 && nb[0] === nb[1];
    const idgham = r.length === 1 && /^[نں]/.test(t0) && doubled && kp + 1 < N && wd(kp + 1) !== wd(kp);
    // lâm de l'article prononcé devant une lettre solaire (« al-shams » au lieu de « ash-shams »)
    const lam = r.length === 1 && t0 === "ل" && doubled && SUN.has(nb[0]) && nb[0] !== "ل" && /ٱل/.test(txt(wd(kp + 1)));
    // hamzat al-wasl prononcée au milieu de la récitation (« wa-ʔal-ladhîna » au lieu de « wal-ladhîna ») ;
    // après un arrêt, elle se prononce : ce n'est alors pas une faute
    const wasl = r.length === 1 && HAMZA.has(t0) && t0 !== "ء" && wd(kp + 1) >= 1 && /ٱ/.test(txt(wd(kp + 1))) && (wStart(kp + 1) || PREFIX.has(tok(kp)))
      && !(sil && sil(on[kp], r[0].t - 2).n >= 6);
    if (idgham) out.push({ w: wd(kp + 1), kind: "idgham", heard: t0, expected: nx, sure: true });
    else if (lam) out.push({ w: wd(kp + 1), kind: "lam", heard: t0, expected: nx, sure: true });
    else if (wasl) out.push({ w: wd(kp + 1), kind: "wasl", heard: t0, sure: true });
    else if (r.length >= 2) out.push({ w: wd(kp), kind: "ajout", heard: heardTxt, sure: true });
  }
  // 3) début du verset : il a commencé autrement (« إِنَّ ٱلَّذِينَ » au lieu de « وَٱلَّذِينَ », verset qui ressemble)
  // premières lettres « alignées » sans y croire (le modèle a entendu autre chose) : comme non dites
  let f1 = first; while (f1 < N && f1 <= first + 6 && !(on[f1] >= 0 && conf[f1] >= Math.log(0.3))) f1++;
  const firstOk = f1 < N && on[f1] >= 0 ? f1 : first;
  const sure0 = k => on[k] >= 0 && conf[k] >= Math.log(0.3);
  const explainedOk = h => { for (let k = 0; k < N; k++) if (sure0(k) && GMAP[ids[k]] === h.gr && h.t >= on[k] - 3 && h.t <= end[k] + 3) return true; return false; };
  let startDone = false;
  if (firstOk > 0 && firstOk <= 6 && on[firstOk] >= 0 && runs.every(r => !r.some(h => h.t < on[firstOk]))) {
    const first = firstOk;
    const pre = heard.filter(h => h.t < on[first] - 1 && !explainedOk(h));
    const voc = pre.filter(h => VOW.includes(TOKENS[h.id].slice(-1)) || stem(TOKENS[h.id]).length > 1);
    if (pre.length >= 1 && voc.length >= 1) {
      const lastW = wd(first - 1);
      out.push({ w: 0, kind: "debut", heard: pre.map(h => TOKENS[h.id]).join(""), expected: ids.slice(0, first).map(x => TOKENS[x]).join(""), words: lastW + 1, sure: true });
      for (let k = 0; k < first; k++) dropOmit.add(k);
      startDone = true;
    }
  } else if (first === 0 && on[0] >= 0) {
    // un mot ajouté juste avant le début (souvent un « وَ » ou un « فَ » en trop)
    const pre = heard.filter(h => h.t < on[0] - 1 && !explained(h));
    const cv = pre.filter(h => VOW.includes(TOKENS[h.id].slice(-1)));
    if (cv.length >= 1 && pre.length <= 6) { out.push({ w: 0, kind: "ajout", heard: pre.map(h => TOKENS[h.id]).join(""), start: true, sure: true }); startDone = true; }
  }
  // début oublié : le verset d'avant vient d'être fini, et celui-ci démarre plus loin (« قُلْ » ou « وَ » oublié…)
  if (needStart && !startDone && first > 0 && solid(first)) {
    const head = []; for (let k = 0; k < first; k++) head.push(k);
    const whole = [...new Set(head.map(wd))].filter(w => units.word.every((x, k) => x !== w || k < first));
    const pre = heard.filter(h => h.t < on[first] - 1 && !explained(h));
    if ((whole.length || head.length >= 2) && !pre.length && !faint(0, first, 0, on[first] - 1)) {
      out.push({ w: whole.length ? whole[0] : wd(0), kind: "debut-oublie", expected: join(head), words: whole.length ? whole : [wd(0)], sure: true });
      head.forEach(k => dropOmit.add(k));
    }
  }
  // fin du verset : il enchaîne sur le verset suivant, mais la fin n'a pas été dite comme dans le texte
  // (fin d'un verset qui ressemble : « غَفُورٌ رَّحِيمٌ » au lieu de « عَلِيمٌ حَكِيمٌ »…), ou elle a été oubliée
  if (needEnd && last >= 0 && last < N - 1 && solid(last)) {
    const tail = []; for (let k = last + 1; k < N; k++) tail.push(k);
    const whole = [...new Set(tail.map(wd))].filter(w => units.word.every((x, k) => x !== w || k > last));
    // (la dernière voyelle ou la dernière lettre qui tombe à l'arrêt n'est pas un oubli)
    const cons = tail.filter(k => !/^[اۥۦ]+$/.test(stem(tok(k))) && stem(tok(k))).length;
    if (whole.length || cons >= 2) {
      const post = heard.filter(h => h.t > end[last] + 1 && !explained(h));
      const voc = post.filter(h => VOW.includes(TOKENS[h.id].slice(-1)) || stem(TOKENS[h.id]).length > 1);
      if (post.length >= 2 && voc.length >= 1) out.push({ w: wd(tail[0]), kind: "fin", heard: post.map(h => TOKENS[h.id]).join(""), expected: join(tail), words: whole.length ? whole : [wd(tail[0])], sure: true });
      else if (!faint(last + 1, N, end[last] + 1, T)) out.push({ w: wd(tail[0]), kind: "fin-oubliee", expected: join(tail), words: whole.length ? whole : [wd(tail[0])], sure: true });
      tail.forEach(k => dropOmit.add(k));
    }
  }
  // 4) à l'endroit d'une lettre, le modèle préfère nettement autre chose :
  //    lettres qui se ressemblent (ح/ه, ع/ء, ص/س, ض/د, ط/ت, ق/ك, ذ/ز/ظ, ث/س, غ/خ, ر/غ…) ; chadda dite simple ;
  //    ikhfâ' (nûn caché) dit avec un n net ; iqlâb (n → m) non fait ; izhâr (n net devant une lettre de la gorge) nasalisé ;
  //    voyelle de la hamza au début d'un mot (إِنَّ / أَنَّ) ; voyelle ajoutée sur une lettre de qalqala (قْ dit قَ)
  for (let k = 0; k < N; k++) {
    if (on[k] < 0 || skipped[k] || dropOmit.has(k)) continue;
    const t = tok(k), b = stem(t), v = t.slice(b.length), c = b[0];
    const alts = []; // [unité, genre, seuil]
    for (const [grp, th] of TWINS) if (grp.includes(c)) for (const x of grp) if (x !== c) alts.push([b.replace(new RegExp(c, "g"), x) + v, "lettre", th]);
    if (b.length === 2 && b[0] === b[1] && !MADD.has(c) && !NAS.has(c)) alts.push([c + v, "chadda", 1.0]);
    const nextC = k + 1 < N ? stem(tok(k + 1)).replace(/ڇ/g, "")[0] : "";
    if (b === "ںںں") alts.push(["ن", "ikhfa", 2.0]);
    if (b === "۾۾۾" && !/م[ْۡ]?$/.test(txt(wd(k)).replace(/[ۖ-ۭ]/g, ""))) alts.push(["ن", "iqlab", 2.0]);
    if (t === "ن" && k + 1 < N && (THROAT.has(nextC) || nextC === "ء")) alts.push(["ںںں", "izhar", 2.0]);
    if (HAMZA.has(t) && t !== "ء" && wStart(k)) for (const x of ["ءَ", "ءُ", "ءِ"]) if (x !== t) alts.push([x, "voyelle", 2.3]);
    if (b.endsWith("ڇ") && QALQ.has(c)) for (const x of "َُِ") alts.push([c + x, "voyelle", 2.3]);
    if (!alts.length) continue;
    const e = TID.get(t); if (e == null) continue;
    let be = -Infinity; const best = new Map();
    for (let f = Math.max(0, on[k] - 1); f <= Math.min(T - 1, end[k] + 1); f++) {
      be = Math.max(be, lp[f * NV + e]);
      for (const a of alts) { const id = TID.get(a[0]); if (id == null) continue; const x = lp[f * NV + id]; if (!(best.get(a) > x)) best.set(a, x); }
    }
    let pick = null, pm = 0;
    for (const [a, x] of best) { const m = x - be - a[2] * SC; if (m >= 0 && (!pick || m > pm)) { pick = a; pm = m; } }
    if (!pick || !solid(near(k, -1)) || !solid(near(k, 1))) continue;
    const [bt, kind] = pick, margin = +(best.get(pick) - be).toFixed(1);
    if (kind === "lettre" || kind === "chadda") {
      const gem = stem(bt).length === 1 && b.length === 2;
      out.push({ w: wd(k), u: k, kind: gem ? "chadda" : "lettre", heard: bt, expected: t, margin, sure: true });
    } else if (kind === "voyelle") {
      const vOf = x => VOW.includes(x.slice(-1)) ? x.slice(-1) : "";
      out.push({ w: wd(k), u: k, kind: "voyelle", heard: bt, expected: t, letter: c, from: vOf(t), to: vOf(bt), margin, sure: true, ...(b.endsWith("ڇ") ? { qalqala: true } : {}) });
    } else out.push({ w: wd(k), u: k, kind, heard: bt, expected: t, margin, sure: true });
  }
  // 4 ter) sans le récitateur : une tout autre lettre entendue très nettement à la place de celle du texte
  //    (le modèle en est sûr, et la lettre attendue n'y est presque pas) — ex. « nahîm » au lieu de « naʿîm »
  if (!(ref && ref.ok && ref.n === N) && g) {
    const done = new Set(out.filter(x => x.u != null).map(x => x.u));
    const sb = x => stem(x).replace(/ڇ/g, "");
    for (let k = 1; k < N - 1; k++) {
      if (on[k] < 0 || skipped[k] || dropOmit.has(k) || done.has(k) || conf[k] >= Math.log(0.3)) continue;
      if (!solid(near(k, -1)) || !solid(near(k, 1))) continue;
      const te = tok(k), be2 = sb(te); if (!be2 || MADD.has(be2[0]) || NAS.has(be2[0]) || /[نںم۾]/.test(be2[0])) continue;
      const e = TID.get(te); if (e == null) continue;
      let bx = -Infinity, bid = -1, ex = -Infinity;
      for (let f = Math.max(0, on[k] - 2); f <= Math.min(T - 1, end[k] + 2); f++) {
        ex = Math.max(ex, g[f * NG + GMAP[e]]);
        for (let v = 0; v < NV; v++) { if (v === BLANK_ID || GMAP[v] === GMAP[e]) continue; const x = lp[f * NV + v]; if (x > bx) { bx = x; bid = v; } }
      }
      if (bid < 0 || bx < Math.log(0.6) || ex > Math.log(0.05)) continue;
      const th = TOKENS[bid], bt = sb(th);
      if (!bt || bt[0] === be2[0] || MADD.has(bt[0]) || NAS.has(bt[0]) || /[نںم۾]/.test(bt[0])) continue;
      // (ce n'est pas la lettre d'à côté entendue un peu tôt ou un peu tard)
      if ([k - 1, k + 1].some(j => j >= 0 && j < N && GMAP[ids[j]] === GMAP[bid])) continue;
      const twin = TWINS.some(([grp]) => grp.includes(be2[0]) && grp.includes(bt[0]));
      out.push({ w: wd(k), u: k, kind: "lettre", heard: th, expected: te, twin, margin: +(bx - ex).toFixed(1), sure: true });
    }
  }
  // 4 bis) comparaison au récitateur, lettre par lettre : on ne te reproche une lettre que là où le modèle l'entend
  //    nettement chez lui (sa « signature ») et nettement autre chose chez toi — ce qui permet d'être bien plus fin
  //    (seuils plus bas) sans fausses alertes là où le modèle lui-même hésite.
  if (ref && ref.ok && ref.n === N && g) {
    const done = new Set(out.filter(x => x.u != null).map(x => x.u));
    const sb = x => stem(x).replace(/ڇ/g, ""), vOf = x => VOW.includes(x.slice(-1)) ? x.slice(-1) : "";
    for (let k = 0; k < N; k++) {
      if (on[k] < 0 || skipped[k] || dropOmit.has(k) || done.has(k)) continue;
      if (ref.on[k] < 0 || ref.mgn[k] > REF_SURE) continue; // chez lui, le modèle n'entend pas cette lettre nettement
      if (!solid(near(k, -1)) || !solid(near(k, 1))) continue;
      // dernière voyelle d'un mot avant un arrêt (ou à la fin) : elle tombe normalement, ce n'est pas une faute
      if (wEnd(k) && (k >= last || (sil && k + 1 < N && on[k + 1] > on[k] && sil(on[k], on[k + 1] - 1).n >= 6))) continue;
      const m = unitMargin(lp, g, T, ids, k, on[k], end[k]);
      if (!m) continue;
      const um = m.mgn, rm = ref.mgn[k] / 10;
      if (um - rm < REF_GAP * SC) continue;
      const th = TOKENS[m.id], te = tok(k), cmp = { user: +um.toFixed(1), ref: +rm.toFixed(1) };
      const bt = sb(th), be2 = sb(te);
      if (!bt || !be2) continue;
      const twin = TWINS.some(([grp]) => grp.includes(be2[0]) && grp.includes(bt[0]));
      const cat = bt === be2 ? "voyelle" : bt[0] === be2[0] ? "chadda" : /[نںم۾]/.test(be2[0] + bt[0]) ? "nun" : twin ? "twin" : "lettre";
      if (um < REF_USER[cat] * SC) continue;
      if (bt === be2) out.push({ w: wd(k), u: k, kind: "voyelle", heard: th, expected: te, letter: be2.slice(-1), from: vOf(te), to: vOf(th), sure: true, ref: cmp, ...(stem(te).endsWith("ڇ") ? { qalqala: true } : {}) });
      else if (bt[0] === be2[0]) { if (!MADD.has(bt[0]) && !NAS.has(bt[0]) && be2.length === 2 && bt.length === 1) out.push({ w: wd(k), u: k, kind: "chadda", heard: th, expected: te, sure: true, ref: cmp }); }
      else if (be2[0] === "ں" && bt === "ن") out.push({ w: wd(k), u: k, kind: "ikhfa", heard: th, expected: te, sure: true, ref: cmp });
      else if (be2[0] === "۾" && bt === "ن") out.push({ w: wd(k), u: k, kind: "iqlab", heard: th, expected: te, sure: true, ref: cmp });
      else if (be2 === "ن" && bt[0] === "ں") out.push({ w: wd(k), u: k, kind: "izhar", heard: th, expected: te, sure: true, ref: cmp });
      else if (!MADD.has(be2[0]) && !MADD.has(bt[0])) out.push({ w: wd(k), u: k, kind: "lettre", heard: th, expected: te, twin, sure: true, ref: cmp });
    }
  }
  // les lettres « oubliées » déjà expliquées par un mot changé ne sont pas dites deux fois
  for (let i = out.length - 1; i >= 0; i--) {
    const x = out[i];
    if ((x.kind === "mot-oublie" || x.kind === "lettre-oubliee" || x.kind === "hamza") && [...dropOmit].some(k => wd(k) === x.w)) out.splice(i, 1);
  }
  // 5) arrêts : un silence (souffle, arrêt) au milieu d'un mot, ou entre deux mots. Entre deux mots, on note sa durée et
  //    s'il a repris un peu avant (on sait alors, avec les signes d'arrêt du mushaf et la nature des mots, si l'arrêt était
  //    bien placé) : { kind: "bord", w : mot avant le silence, sil : trames de 40 ms, rep : reprise en arrière }
  if (sil) {
    const nearRep = (a, b) => reps.some(([x, y]) => y >= a - 10 && x <= b + 10);
    for (let k = Math.max(0, first); k < last; k++) {
      if (!solid(k) || !solid(k + 1) || on[k + 1] <= on[k]) continue;
      const s = sil(on[k] - 2, on[k + 1] - 1);
      if (wd(k) === wd(k + 1)) {
        // coupure dans le mot : un vrai silence (pas une lettre qui se ferme, comme ت ou ق)
        if (s.n >= 10 && !nearRep(s.a, s.b)) out.push({ w: wd(k), kind: "coupure", sil: s.n, sure: true });
      } else out.push({ w: wd(k), kind: "bord", sil: s.n, rep: s.n >= 6 && nearRep(s.a, s.b) });
    }
  }
  return out;
}
