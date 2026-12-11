// Rihal — reconnaissance de la récitation, entièrement sur l'appareil : ta voix n'est jamais envoyée sur internet.
// Modèle : Zipformer2-CTC de Quran-Lab, affiné par le projet Tilawa sur des dizaines de milliers de récitations
// (studio, téléphone, débutants) — licence NPL-1.2, voir models/NOTICE.txt.
// Moteur de recherche et de suivi mot à mot : @tilawa/core (licence MIT), compilé dans tilawa/.
import { createZipformerSession } from "./tilawa/recitation/session.js";
import * as VX from "./voix.js?v=20";
import * as DUR from "./duree.js?v=20";
import { createAnalyzer } from "./analyse.js?v=20";
import { StructuralRules } from "./tilawa/recitation/structural.js";
import { KaldiFbank } from "./tilawa/recitation/fbank.js";

const ORT_CDN = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.24.2/dist/";
const MODEL = "models/zipformer_a0w_ep1_a05.int8.onnx", CORPUS = "models/zipformer_quran.json";
const SIZES = { [MODEL]: 69246033, [CORPUS]: 5453439 };
const CACHE = "rihal-models-v1";
const FRAME = 640;   // une trame du modèle = 40 ms = 640 échantillons à 16 kHz
const LAT = 0;       // décalage trame -> instant réel (échantillons), mesuré sur des récitations alignées
// Réglages du suivi : en mémorisation on répète souvent un verset ou un bout de verset, la reprise doit coûter peu.
const CFG = Object.assign({ repeatCost: 2 }, self.__recoCfg || {});

let sess = null, raw = null, loading = null, port = null;
let q = [], qn = 0, busy = false, on = false;
let DBG = false;
let ADP = null, rawAccept = null; // adaptateur de ta voix (voix.js)
// ce que le modèle a entendu, trame par trame (≈ 90 s), pour dire précisément quelle voyelle ou quel mot a changé
const RING = { cap: 2250, lp: null, g: new Float64Array(2250), n: 0, t0: 0, idx: 0 };
function ringPush(lp, T) {
  if (!T) return; if (!RING.lp) RING.lp = new Float32Array(RING.cap * 251);
  for (let t = 0; t < T; t++) { const k = RING.n % RING.cap; RING.lp.set(lp.subarray(t * 251, (t + 1) * 251), k * 251); RING.g[k] = RING.t0 + RING.idx * FRAME; RING.idx++; RING.n++; }
}
// énergie du son par pas de 10 ms (indice global d'échantillon / 160), ≈ 90 s : repère les vrais silences (souffle, arrêt)
const EN = { cap: 9000, p: new Float32Array(9000), h: -1, acc: 0, n: 0 };
function enFeed(x, g0) {
  for (let i = 0; i < x.length; i++) {
    const h = Math.floor((g0 + i) / 160);
    if (h !== EN.h) {
      if (EN.h >= 0 && EN.n) EN.p[EN.h % EN.cap] = EN.acc / EN.n;
      for (let q = Math.max(EN.h + 1, h - EN.cap); q < h; q++) if (q >= 0) EN.p[q % EN.cap] = NaN; // son sauté : inconnu
      EN.h = h; EN.acc = 0; EN.n = 0;
    }
    EN.acc += x[i] * x[i]; EN.n++;
  }
}
function enAt(g) { // niveau (dB) des 40 ms qui commencent à l'échantillon g
  const h0 = Math.floor(g / 160); let s = 0, n = 0;
  for (let h = h0; h < h0 + 4; h++) if (h >= 0 && h < EN.h && EN.h - h < EN.cap) { const v = EN.p[h % EN.cap]; if (v === v) { s += v; n++; } }
  return n ? 10 * Math.log10(s / n + 1e-10) : NaN;
}
const RATE = DUR.newRate(); // ton rythme (syllabe courte, madd naturel), appris en continu pendant que tu récites
let VCUR = null; // verset en cours (une « tentative ») : { s, a, ga, gl, w0, wMax, wLast, prev }
let PEND = null; // glissement ou verset sauté repéré, en attente de confirmation
let AN = null;   // analyse des versets (analyse.js)
let perfAudio = 0, perfMs = 0;
let fed = 0, base = 0, evs = [], lastSent = "", aySent = "", hint = null, searchHeard = 0;

const post = (m, tr) => tr ? postMessage(m, tr) : postMessage(m);
self.__reco = { idle: () => !busy && qn < 4800 }; // pour les tests automatiques
// (tests automatiques : suivi verset par verset sans le modèle — on lui donne les sons déjà placés dans le texte)
// (essais hors navigateur : le vrai pipeline, avec le modèle exécuté par un autre programme)
self.__reco.boot = async (src, r) => { raw = r; return boot(src); };
self.__reco.an = () => AN;
self.__reco.idle = () => !busy && qn < 4800 && !REF.running;
self.__reco.refIdle = () => !REF.running && !REF.cur && !REF.q.length && !REF.want.size;
// (tests automatiques : calcul de la signature du récitateur avec un faux modèle)
self.__reco.ref = { state: () => ({ q: REF.q.length, mem: [...REF.mem.keys()], att: [...REF.att.keys()], cur: !!REF.cur, level: REF.level }), get: k => REF.mem.get(k), setSess: (r, an, runner) => { raw = r; AN = an; sess = { runner, config: { lostRate: 0.35 } }; }, att: A => { REF.att.set(A.s + ":" + A.a, A); }, tick: () => refTick() };
self.__reco.trk = (r, an) => { raw = r; AN = an; sess = sess || { config: { lostRate: 0.35 } }; VCUR = null; PEND = null; SW = null; return { step: c => stepChar(c), end: () => endTrack(), state: () => ({ VCUR, PEND }) }; };

// fichier du modèle : depuis le cache de l'appareil, sinon téléchargé une fois (avec avancement)
async function getBytes(url, prog) {
  let c = null;
  try { c = await caches.open(CACHE); } catch (_) {}
  let r = c ? await c.match(url).catch(() => null) : null;
  if (r) { const b = await r.arrayBuffer(); prog(b.byteLength); return b; }
  r = await fetch(url);
  if (!r.ok) throw new Error("téléchargement impossible (" + r.status + ")");
  let buf;
  const rd = r.body && r.body.getReader ? r.body.getReader() : null;
  if (!rd) buf = new Uint8Array(await r.arrayBuffer());
  else {
    const parts = []; let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; prog(n); }
    buf = new Uint8Array(n); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; }
  }
  prog(buf.length);
  if (c) await c.put(url, new Response(buf, { headers: { "content-type": "application/octet-stream" } })).catch(() => {});
  return buf.buffer;
}

async function load(ortUrl) {
  const got = {}, total = SIZES[MODEL] + SIZES[CORPUS];
  const prog = k => n => { got[k] = n; let s = 0; for (const v of Object.values(got)) s += v; post({ t: "progress", loaded: Math.min(s, total), total }); };
  const ortP = import(ortUrl || ORT_CDN + "ort.wasm.min.mjs");
  const [mb, cb] = await Promise.all([getBytes(MODEL, prog(MODEL)), getBytes(CORPUS, prog(CORPUS))]);
  raw = JSON.parse(new TextDecoder().decode(cb));
  post({ t: "progress", loaded: total, total, step: "engine" });
  const ort = await ortP;
  if (!ortUrl && ort.env && ort.env.wasm) { ort.env.wasm.wasmPaths = ORT_CDN; ort.env.wasm.numThreads = 1; }
  return boot({ ort, model: new Uint8Array(mb) });
}
// src : { ort, model } (appli) ou { session, Tensor } (essais hors navigateur, modèle exécuté ailleurs)
async function boot(src) {
  const t0 = performance.now();
  sess = await createZipformerSession({ ...src, corpus: raw, structural: false, enableFallback: false, debug: true, config: CFG, onEvent: m => { if (m.type === "debug") evs.push(m); } });
  // ta voix : la petite correction apprise à l'étalonnage s'applique à chaque trame du modèle
  const runner = sess.runner;
  rawAccept = runner.accept.bind(runner);
  runner.accept = async f => { const r = await rawAccept(f); if (ADP && ADP.on && r.frames && r.encoder) VX.applyAdapter(ADP, r.logProbs, r.encoder, r.frames); ringPush(r.logProbs, r.frames); return r; };
  const rawReset = runner.reset.bind(runner);
  runner.reset = () => { rawReset(); RING.t0 = fed; RING.idx = 0; };
  try { ADP = (await VX.loadAdapter()) || null; } catch (_) { ADP = null; }
  // analyse de chaque verset récité ; versets qui se ressemblent (index de Tilawa) chargés en arrière-plan
  let RULES = null;
  import("./tilawa/recitation/structural-index.json.js").then(m => { RULES = new StructuralRules(sess.corpus, m.default); }).catch(err => { if (DBG) console.log("RECO index", err); });
  AN = createAnalyzer(raw, { rules: () => RULES, morpho });
  // petit essai à vide : le premier calcul est toujours plus lent
  await sess.feed(new Float32Array(16000)); sess.reset();
  return { ms: Math.round(performance.now() - t0), voice: voiceInfo() };
}

const toG = f => base + f * FRAME + LAT;
const ayahWords = (s, a) => { try { return raw.surahs[s - 1].ayahs[a - 1].w.map(x => x[2]); } catch (_) { return []; } };

// numéro de la récitation en cours (donné par l'écran) : chaque analyse le porte, l'écran sait ainsi à quelle récitation
// elle appartient, même quand elle arrive une fois le micro fermé
let GEN = null;
const DIAGS = new Set(); // analyses de versets en cours de calcul
function begin(gen) {
  GEN = gen == null ? null : gen;
  if (!sess) return;
  sess.reset();
  if (hint) sess.engine.setHint(hint);
  EN.h = -1; EN.acc = 0; EN.n = 0;
  q = []; qn = 0; fed = 0; base = 0; on = true; ending = false; lastSent = ""; aySent = ""; searchHeard = 0; VCUR = null; PEND = null; SW = null; TRK.tr = null; TRK.i = 0; RING.n = 0; RING.t0 = 0; RING.idx = 0;
  AUD.hi = 0;
}

function onPort(e) {
  const m = e.data;
  if (m.t === "begin") { begin(m.gen); return; }
  if (m.t === "end") { if (!on) { post({ t: "ended", gen: GEN }); return; } ending = true; pump(); return; }
  if (!on || !sess || !m.x) return;
  let x = m.x;
  const expect = fed + qn;
  if (m.g > expect) { // trou dans le son : on comble par du silence (au plus 1 s), sinon on repart de là
    const gap = m.g - expect;
    if (gap > 16000 && !q.length) { fed = m.g; base = m.g; sess.reset(); if (hint) sess.engine.setHint(hint); }
    else { const z = new Float32Array(Math.min(gap, 16000)); q.push(z); qn += z.length; }
  } else if (m.g < expect) { // déjà entendu (reprise) : on saute la partie commune
    const skip = expect - m.g; if (skip >= x.length) return; x = x.subarray(skip);
  }
  q.push(x); qn += x.length;
  pump();
}

let ending = false; // fin de séance demandée : on écoute ce qui reste dans la file, puis on clôt le dernier verset
async function pump() {
  if (busy || !sess) return;
  busy = true;
  try {
    // (fin de séance : un peu de silence pousse les derniers sons hors du modèle)
    if (ending && on && !q.some(a => a.flush)) { const z = new Float32Array(6400); z.flush = true; q.push(z); qn += z.length; }
    while (on && (qn >= 4800 || (ending && qn > 0))) {
      if (qn > 16000 * 12) { // l'appareil n'arrive pas à suivre : on lâche le retard et on repart sur le son récent
        let drop = qn - 16000 * 2; while (drop > 0 && q.length) { const a = q[0]; if (a.length <= drop) { q.shift(); qn -= a.length; fed += a.length; drop -= a.length; } else { q[0] = a.subarray(drop); qn -= drop; fed += drop; drop = 0; } }
        base = fed; sess.reset(); if (hint) sess.engine.setHint(hint); lastSent = ""; post({ t: "slow" });
      }
      const n = Math.min(qn, 32000), x = new Float32Array(n);
      let o = 0;
      while (o < n) { const a = q[0], k = Math.min(a.length, n - o); x.set(a.subarray(0, k), o); o += k; if (k === a.length) q.shift(); else q[0] = a.subarray(k); }
      enFeed(x, fed); audFeed(x, fed);
      qn -= n; fed += n; // compté tout de suite : le son qui arrive pendant le calcul suit sans trou
      evs = [];
      const t0 = performance.now();
      await sess.feed(x);
      perfMs += performance.now() - t0; perfAudio += n;
      if (perfAudio >= 16000 * 10) { post({ t: "perf", x: +(perfAudio / 16 / Math.max(1, perfMs)).toFixed(1) }); perfAudio = 0; perfMs = 0; } // combien de fois plus vite que la voix
      after();
    }
  } catch (err) { post({ t: "fail", msg: String(err && err.message || err) }); on = false; }
  busy = false;
  if (ending && (!on || qn === 0)) {
    ending = false; on = false; q = []; qn = 0; endTrack();
    // fin de la récitation : quand les dernières analyses sont parties, on le dit (l'écran n'a plus à attendre)
    const g = GEN; Promise.allSettled([...DIAGS]).then(() => post({ t: "ended", gen: g }));
  }
  refTick(); // calculs du récitateur de référence en attente : entre deux morceaux de ta voix
}

let relockTo = null; // l'écran a reconnu un verset identique plus proche : on y recale le suivi (entre deux calculs)
function after() {
  const eng = sess.engine;
  // le suivi a été remplacé (silence, fin de sourate, autre sourate) : on lit d'abord ses derniers sons, avec l'ancien repère de temps
  if (TRK.tr && TRK.tr !== eng.tracker) readTrail(TRK.tr);
  if (relockTo && eng.state === "tracking" && eng.tracker) {
    const r = relockTo; relockTo = null;
    try {
      const n = ayahWords(r.s, r.a).length;
      if (n && eng.corpus.wordAyah[eng.tracker.cursorWordIndex] !== r.a) { readTrail(eng.tracker); eng.track(r.s, r.a, Math.max(0, Math.min(n - 1, r.w))); TRK.relock = true; lastSent = ""; hint = { surah: r.s, ayah: r.a }; eng.setHint(hint); if (DBG) console.log("RECO recalé (verset identique)", r.s + ":" + r.a); }
    } catch (err) { if (DBG) console.log("RECO relock", err); }
  }
  for (const ev of evs) {
    const d = ev.data || {};
    if (ev.event === "idle" || ev.event === "completed") { base = fed; lastSent = ""; } // le décodeur repart de zéro
    else if (ev.event === "located" || ev.event === "relocated") {
      const tr = eng.tracker;
      const s = d.surah != null ? d.surah : d.to && d.to.surah, a = d.ayah != null ? d.ayah : d.to && d.to.ayah, w = d.word != null ? d.word : d.to ? d.to.word : 0;
      const g0 = tr && tr.heard.length ? toG(tr.heard[0].frame) : fed;
      post({ t: "loc", how: ev.event, s, a, w, g0, at: fed, aw: ayahWords(s, a) });
      if (DBG) console.log("RECO loc", ev.event, s + ":" + a + ":" + w, "g0", (g0 / 16000).toFixed(2), "at", (fed / 16000).toFixed(2), "entendu:", sess.transcript.slice(-80));
      aySent = s + ":" + a;
      if (ev.event === "relocated") TRK.reloc = true;
    }
  }
  if (eng.state !== "tracking") {
    const n = eng.heardTotal || 0;
    if (n !== searchHeard) { searchHeard = n; post({ t: "search", chars: n, at: fed }); }
    return;
  }
  // chaque son entendu depuis la dernière fois : à quel verset, quel mot (tentatives, glissements, versets sautés)
  readTrail(eng.tracker);
  const p = position(eng);
  if (!p) return;
  const key = `${p.s}:${p.a}:${p.w}:${Math.round(p.cf * 4)}:${p.lost ? 1 : 0}`;
  if (key === lastSent) return;
  lastSent = key;
  const ak = p.s + ":" + p.a;
  if (ak !== aySent) { p.aw = ayahWords(p.s, p.a); aySent = ak; }
  // versets qui se répètent (فَبِأَيِّ آلَاءِ رَبِّكُمَا…) : si le suivi doit chercher à nouveau, il prend l'occurrence
  // la plus proche de l'endroit où tu en es (le verset en cours, ou le suivant si tu es à la fin)
  if (!p.lost) {
    const nw = ayahWords(p.s, p.a).length, nextA = p.w >= nw - 2 && p.a < (raw.surahs[p.s - 1] ? raw.surahs[p.s - 1].ayahs.length : 0) ? p.a + 1 : p.a;
    if (!hint || hint.surah !== p.s || hint.ayah !== nextA) { hint = { surah: p.s, ayah: nextA }; eng.setHint(hint); }
  }
  post({ t: "pos", ...p, at: fed });
}

/* ---------- suivi verset par verset : chaque « tentative » d'un verset est analysée à part ----------
   On lit le suivi son par son (pas seulement la position toutes les 2 s : un verset court peut tenir entre deux calculs).
   - fin d'une tentative = dernier son entendu DANS ce verset (pas le début du suivant : le suivi peut sauter en avance) ;
   - il reprend plus haut dans le verset : la tentative d'avant est analysée, une nouvelle commence ;
   - il passe au verset suivant : on sait que la fin de l'un et le début de l'autre devaient être dits ;
   - il passe ailleurs au milieu d'un verset, juste après des mots communs à un autre verset, et continue avec la suite
     de cet autre verset : glissement vers un verset qui ressemble (mutashâbih) — confirmé quand il y avance d'un mot ;
   - il finit un verset et commence un verset plus loin (2 à 4 versets plus loin) : verset(s) sauté(s). */
const TRK = { tr: null, i: 0, reloc: false, relock: false };
let SW = null; // changement de verset en cours de confirmation (le suivi hésite parfois un instant)
function lostAt(tr, i) { // même règle que le suivi (Tilawa) : coût moyen sur les 120 derniers sons
  if (i + 1 < 24) return false;
  const w = Math.min(120, i + 1), b = i + 1 - w > 0 ? tr.costs[i - w] : 0;
  return (tr.costs[i] - b) / w >= (sess.config.lostRate || 0.35);
}
function readTrail(tr) {
  if (!tr || !AN) return;
  if (TRK.tr !== tr) { TRK.tr = tr; TRK.i = 0; }
  const C = sess.corpus, H = tr.heard;
  if (TRK.i > H.length) TRK.i = H.length;
  if (TRK.i === H.length) return;
  const wordOf = c => c <= 0 ? 0 : tr.localWordOfPos[Math.min(c, tr.len) - 1];
  try {
    for (let i = TRK.i; i < H.length; i++) {
      const wi = tr.firstWord + wordOf(tr.trail[i]);
      stepChar({ s: C.wordSurah[wi], a: C.wordAyah[wi], w: C.wordInAyah[wi], g: toG(H[i].frame), lost: lostAt(tr, i) });
    }
  } catch (err) { if (DBG) console.log("RECO suivi", err); }
  TRK.i = H.length; TRK.reloc = false; TRK.relock = false;
}
const newV = (c, prev, c1) => ({ s: c.s, a: c.a, ga: c.g, gl: c1 ? c1.g : c.g, w0: c.w, wMax: Math.max(c.w, c1 ? c1.w : 0), wLast: c1 ? c1.w : c.w, prev, back: null, extra: null });
function stepChar(c) {
  if (c.lost) return; // position pas sûre : on ne change rien
  if (VCUR && VCUR.s === c.s && VCUR.a === c.a) { SW = null; advance(c); return; }
  // un autre verset : on attend quelques sons pour être sûr
  if (!SW || SW.c.s !== c.s || SW.c.a !== c.a) SW = { c, n: 1 }; else SW.n++;
  if (SW.n >= 4 || TRK.reloc || TRK.relock || !VCUR) { const c0 = SW.c; SW = null; enter(c0, c); }
}
function advance(c) {
  const V = VCUR;
  // reprise pas encore confirmée : le suivi était revenu en arrière, puis il saute d'un coup au-delà de là où il en
  // était, sans repasser par les mots entre les deux. Ce n'était pas une reprise : un mot oublié (ou mal dit) a été
  // pris pour un mot plus haut. On recolle les deux morceaux : le verset est jugé en entier, d'un seul tenant.
  if (V.from) {
    const F = V.from;
    if (c.w >= F.wLast && V.wMax < F.wLast - 1 && c.w - V.wMax >= 2) {
      VCUR = F; F.closed = false; F.back = null;
      F.gl = c.g; F.wMax = Math.max(F.wMax, c.w); F.wLast = c.w;
      if (DBG) console.log("RECO fausse reprise recollée", F.s + ":" + F.a, "mot", c.w);
      return;
    }
    // vraie reprise (il redit les mots dans l'ordre, ou ça dure) : la tentative d'avant est jugée
    if (V.wMax >= F.wLast - 1 || c.g - V.ga > 4 * 16000) { V.from = null; closeVerse(F, null); }
  }
  // il reprend plus haut dans le verset (2 mots ou plus en arrière, et ça dure) : nouvelle tentative (jugée dès que
  // la reprise se confirme)
  if (c.w <= V.wLast - 2) {
    if (!V.back) V.back = { c, n: 1 }; else V.back.n++;
    if (V.back.n >= 6) {
      const b = V.back.c; V.back = null; if (PEND && PEND.B === V) resolvePend(false);
      if (V.from) { closeVerse(V.from, null); V.from = null; }
      VCUR = newV(b, null, c); VCUR.from = V;
    }
    return;
  }
  V.back = null;
  V.gl = c.g; V.wMax = Math.max(V.wMax, c.w); V.wLast = c.w;
  if (PEND && PEND.B === V && c.w >= PEND.w + (PEND.kind === "skip" ? 2 : 1)) resolvePend(true);
}
function enter(c0, c) {
  if (VCUR && VCUR.from) { closeVerse(VCUR.from, null); VCUR.from = null; }
  const A = VCUR;
  // il revient au verset qu'il venait de quitter : ce n'était qu'un passage du suivi (ou il s'est repris aussitôt)
  if (PEND && PEND.kind === "slip" && PEND.V.s === c0.s && PEND.V.a === c0.a) {
    VCUR = PEND.V; PEND = null; VCUR.closed = false; VCUR.gl = c.g; VCUR.wMax = Math.max(VCUR.wMax, c.w); VCUR.wLast = c.w;
    return;
  }
  if (PEND) resolvePend(c0.s === PEND.B.s && c0.a === PEND.B.a + 1); // il a continué dans l'autre verset : confirmé
  if (!A) { VCUR = newV(c0, null, c); return; }
  const nwA = ayahWords(A.s, A.a).length, done = A.wMax >= nwA - 2;
  const isNext = c0.s === A.s && c0.a === A.a + 1;
  let pend = null;
  if (!isNext && !TRK.relock) {
    const cross = c0.s !== A.s || TRK.reloc;
    const sh = AN.shared(A, A.wLast, c0, cross ? Math.max(0, c0.w - 6) : c0.w, cross ? c0.w + 10 : Math.max(c0.w, c.w));
    if (sh) pend = { kind: "slip", V: A, sh, cross };
    else if (c0.s === A.s && c0.a >= A.a + 2 && c0.a <= A.a + 4 && done && c0.w <= 1 && !AN.sameStart(A.s, A.a + 1, c0.a)) pend = { kind: "skip", V: A };
  }
  VCUR = newV(c0, { s: A.s, a: A.a, done: done && isNext }, c);
  if (!pend) { closeVerse(A, isNext ? c0 : null); return; }
  PEND = { ...pend, B: VCUR, w: c0.w };
  if (pend.kind === "skip") closeVerse(A, null);
  // changement de sourate (le suivi a dû chercher ailleurs : preuve forte), ou 3 mots communs ou plus : confirmé tout de suite
  if (pend.kind === "slip" && (pend.cross || pend.sh.k >= 3)) resolvePend(true);
}
function resolvePend(ok) {
  const P = PEND; if (!P) return;
  PEND = null;
  if (P.kind === "slip") {
    if (ok) {
      const A = P.V, B = P.B, sh = P.sh, WA = verseWords(A.s, A.a), WB = verseWords(B.s, B.a), after = sh.divA >= WA.length;
      const item = { kind: "glisse", to: { s: B.s, a: B.a, w: sh.divB }, said: WB.slice(sh.divB, sh.divB + 3).map(x => x[2]).join(" "),
        shared: WA.slice(Math.max(0, sh.divA - sh.k), sh.divA).map(x => x[2]).join(" "), expected: after ? "" : WA.slice(sh.divA, sh.divA + 3).map(x => x[2]).join(" "), after };
      const w = after ? WA.length - 1 : sh.divA;
      A.extra = [{ w, item }];
      post({ t: "slip", s: A.s, a: A.a, w, to: item.to, said: item.said, shared: item.shared, expected: item.expected, after, aw: ayahWords(A.s, A.a) });
      if (DBG) console.log("RECO glissement", A.s + ":" + A.a + ":" + w, "→", B.s + ":" + B.a + ":" + sh.divB, "mots communs", sh.k);
    }
    closeVerse(P.V, null);
  } else if (ok) {
    post({ t: "skipv", s: P.V.s, from: P.V.a + 1, to: P.B.a - 1 });
    if (DBG) console.log("RECO verset(s) sauté(s)", P.V.s + ":" + (P.V.a + 1) + "–" + (P.B.a - 1));
  }
}
function endTrack() {
  if (VCUR && VCUR.from) { closeVerse(VCUR.from, null); VCUR.from = null; }
  if (PEND) resolvePend(PEND.kind === "skip" ? VCUR === PEND.B && VCUR.wMax >= 2 : VCUR === PEND.B && VCUR.wMax > PEND.w);
  if (VCUR) closeVerse(VCUR, null, true);
  VCUR = null; SW = null; TRK.tr = null; TRK.i = 0;
}
// une tentative est finie : on l'analyse. next = premier son du verset suivant (s'il enchaîne sur le suivant)
function closeVerse(V, next, atEnd) {
  if (!V || V.closed) return;
  V.closed = true;
  const nw = ayahWords(V.s, V.a).length;
  // le suivi n'est passé par là qu'un instant : rien à juger
  if (V.wMax - V.w0 < 1 && V.gl - V.ga < 1.5 * 16000 && nw > 3 && !(V.extra && V.extra.length)) return;
  const needEnd = !!next && next.w <= 1;
  const needStart = !!(V.prev && V.prev.done && V.prev.s === V.s && V.prev.a === V.a - 1);
  const p = diagVerse(V, { needStart, needEnd, nextG: needEnd ? next.g : null, next: needEnd ? next : null, atEnd: !!atEnd && V.wMax < nw - 1 });
  DIAGS.add(p); p.finally(() => DIAGS.delete(p));
}
// frontière entre deux versets enchaînés, trouvée en analysant le premier : le suivant commence là
const CUT = new Map();

// où en est le récitant : dernier son reconnu -> mot (et part du mot) dans le texte, et à quel instant
function position(eng) {
  const tr = eng.tracker;
  if (!tr || !tr.heard.length) return null;
  const C = sess.corpus, k = tr.heard.length - 1, cell = tr.trail[k];
  const wordOf = c => c <= 0 ? 0 : tr.localWordOfPos[Math.min(c, tr.len) - 1];
  const lw = wordOf(cell), wi = tr.firstWord + lw;
  const s = C.wordSurah[wi], a = C.wordAyah[wi], w = C.wordInAyah[wi];
  const ws = tr.wordStarts[lw], we = lw + 1 < tr.wordStarts.length ? tr.wordStarts[lw + 1] : tr.len;
  const cf = Math.max(0, Math.min(1, (cell - ws) / Math.max(1, we - ws)));
  // début (entendu) du verset en cours
  let j = k;
  while (j > 0 && k - j < 800 && C.wordAyah[tr.firstWord + wordOf(tr.trail[j - 1])] === a) j--;
  return { s, a, w, cf, g: toG(tr.heard[k].frame), ga: toG(tr.heard[j].frame), lost: !!tr.lost, n: tr.heard.length };
}

self.onmessage = e => {
  const m = e.data;
  if (m.t === "init") {
    DBG = !!m.ortUrl;
    if (!loading) loading = load(m.ortUrl).then(r => { post({ t: "ready", ...r }); refTick(); }, err => { loading = null; post({ t: "error", msg: String(err && err.message || err) }); });
  } else if (m.t === "port") {
    port = m.port; port.onmessage = onPort;
  } else if (m.t && m.t.startsWith("cal")) { calMsg(m);
  } else if (m.t === "relock") {
    relockTo = { s: m.s, a: m.a, w: m.w || 0 };
  } else if (m.t === "hint") {
    hint = m.s ? { surah: m.s, ayah: m.a || 1 } : null;
    if (sess) sess.engine.setHint(hint);
  } else if (m.t === "ref") { refAdd(m);
  } else if (m.t === "level") { REF.level = m.v || 2;
  }
};

/* ---------- ta voix, gardée ≈ 95 s : pour te faire réécouter tes erreurs ---------- */
const AUD = { cap: 16000 * 95, b: null, hi: 0 };
function audFeed(x, g0) {
  if (!AUD.b) AUD.b = new Int16Array(AUD.cap);
  for (let i = 0; i < x.length; i++) { const v = x[i]; AUD.b[(g0 + i) % AUD.cap] = v >= 1 ? 32767 : v <= -1 ? -32767 : Math.round(v * 32767); }
  AUD.hi = Math.max(AUD.hi, g0 + x.length);
}
function audClip(g0, g1) {
  g0 = Math.max(0, g0, AUD.hi - AUD.cap + 1); g1 = Math.min(g1, AUD.hi);
  if (!AUD.b || g1 - g0 < 1600) return null;
  const out = new Int16Array(g1 - g0);
  for (let g = g0; g < g1; g++) out[g - g0] = AUD.b[g % AUD.cap];
  return { pcm: out, g0 };
}

/* ---------- le récitateur de référence, écouté par le même modèle que toi ----------
   Pour chaque verset, on fait passer sa récitation dans le modèle (en arrière-plan, entre deux morceaux de ta voix) et on
   garde sa « signature » : où tombe chaque lettre, et à quel point le modèle l'entend nettement chez lui. Tes lettres et
   tes durées sont alors jugées par rapport à lui : là où le modèle l'entend parfaitement, on peut être bien plus exigeant
   avec toi ; là où le modèle hésite déjà chez lui, on ne te reproche rien. Gardée sur l'appareil (calculée une fois). */
const REFV = 1;
const REF = { rec: null, level: 2, q: [], cur: null, mem: new Map(), runner: null, running: false, want: new Set(), att: new Map(), db: null };
const refKey = (rec, s, a) => `${rec}|${s}:${a}|${REFV}`;
function refDb() {
  if (!REF.db) REF.db = new Promise((res, rej) => { const r = indexedDB.open("rihal-ref", 1); r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains("stats")) r.result.createObjectStore("stats"); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }).catch(() => null);
  return REF.db;
}
async function refGet(k) {
  const d = await refDb(); if (!d) return null;
  return new Promise(res => { try { const t = d.transaction("stats").objectStore("stats").get(k); t.onsuccess = () => res(t.result || null); t.onerror = () => res(null); } catch (_) { res(null); } });
}
async function refPut(k, v) { const d = await refDb(); if (!d) return; try { d.transaction("stats", "readwrite").objectStore("stats").put(v, k); } catch (_) {} }
async function refAdd(m) {
  if (!m.s || !m.a || !m.x16) return;
  REF.rec = m.rec;
  const k = refKey(m.rec, m.s, m.a);
  if (REF.mem.has(k) || REF.want.has(k)) return;
  REF.want.add(k);
  const hit = await refGet(k);
  if (hit) { REF.want.delete(k); refSet(k, hit, m.s, m.a); return; }
  REF.q.push({ k, s: m.s, a: m.a, x: m.x16 });
  while (REF.q.length > 12) REF.want.delete(REF.q.shift().k); // il est passé loin de là : les plus anciens attendront
  refTick();
}
function refSet(k, st, s, a) {
  REF.mem.set(k, st); if (REF.mem.size > 500) REF.mem.delete(REF.mem.keys().next().value);
  // ce verset a déjà été analysé sans lui : on le refait, avec lui
  const A = REF.att.get(s + ":" + a);
  if (A && k === refKey(REF.rec, s, a)) { REF.att.delete(s + ":" + a); diagRun(A).catch(() => {}); }
}
const refOf = (s, a) => REF.rec != null ? REF.mem.get(refKey(REF.rec, s, a)) || null : null;
async function refTick() {
  if (REF.running || !sess || (!REF.q.length && !REF.cur)) return;
  if (busy || (on && qn >= 4800)) return; // ta voix passe d'abord (pump relance ce calcul après)
  REF.running = true; busy = true;
  let j = null;
  try {
    if (!REF.cur) {
      j = REF.q.shift();
      const fb = new KaldiFbank();
      j.frames = [...fb.acceptWaveform(j.x), ...fb.acceptWaveform(new Float32Array(16000 * 1.5)), ...fb.inputFinished()];
      j.x = null; j.i = 0; j.lps = []; j.T = 0;
      if (!REF.runner) { const r = sess.runner; REF.runner = new r.constructor(r.session, r.io, r.Tensor); } // même modèle, état à part
      REF.runner.reset();
      REF.cur = j;
    }
    j = REF.cur;
    const chunk = j.frames.slice(j.i, j.i + 200);
    const p = runLock.then(() => REF.runner.accept(chunk)); runLock = p.catch(() => {});
    const r = await p;
    j.i += 200;
    if (r.frames) { j.lps.push(new Float32Array(r.logProbs.subarray(0, r.frames * 251))); j.T += r.frames; }
    if (j.i >= j.frames.length) {
      REF.cur = null;
      const lp = new Float32Array(j.T * 251); let o = 0; for (const x of j.lps) { lp.set(x, o); o += x.length; }
      const units = VX.verseUnits(verseWords(j.s, j.a).map(z => z[1]));
      const st = DUR.refStats(lp, j.T, units);
      REF.want.delete(j.k);
      refPut(j.k, st); refSet(j.k, st, j.s, j.a);
      if (DBG) console.log("RECO réf", j.k, "lettres sûres", st.cover, "trames", j.T);
    }
  } catch (err) { if (j) { REF.cur = null; REF.want.delete(j.k); } if (DBG) console.log("RECO réf", err); }
  busy = false; REF.running = false;
  if (on && qn >= 4800) pump();
  if (REF.q.length || REF.cur) setTimeout(refTick, 0);
}

/* ---------- « Apprendre ma voix » : enregistrement des versets d'étalonnage et apprentissage ---------- */
function voiceInfo() { return ADP && ADP.A ? { on: !!ADP.on, base: ADP.base, after: ADP.after, n: ADP.n, min: ADP.min, date: ADP.date } : null; }
function resampler(rate) { // même passage au 16 kHz que worker.js (filtre passe-bas puis interpolation)
  const SR = 16000, step = rate / SR; let t = 0, last = 0;
  const fc = 0.45 * SR / rate, N = rate > SR * 1.05 ? 32 : 0, h = new Float32Array(2 * N + 1);
  if (N) { let sum = 0; for (let k = -N; k <= N; k++) { const x = k === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * k) / (Math.PI * k); const w = 0.42 + 0.5 * Math.cos(Math.PI * k / (N + 1)) + 0.08 * Math.cos(2 * Math.PI * k / (N + 1)); h[k + N] = x * w; sum += x * w; } for (let k = 0; k < h.length; k++) h[k] /= sum; }
  let hist = new Float32Array(2 * N);
  const lp = input => { if (!N) return input; const x = new Float32Array(hist.length + input.length); x.set(hist); x.set(input, hist.length); const out = new Float32Array(input.length); for (let i = 0; i < input.length; i++) { let acc = 0; for (let k = 0; k < h.length; k++) acc += h[k] * x[i + k]; out[i] = acc; } hist = x.slice(x.length - 2 * N); return out; };
  return raw => { const input = lp(raw); const out = new Float32Array(Math.max(0, Math.ceil((input.length - 1 - t) / step) + 1)); let n = 0; while (t + 1 < input.length) { const i = Math.floor(t), fr = t - i; const a = i < 0 ? last : input[i], b = input[i + 1]; out[n++] = a + (b - a) * fr; t += step; } t -= input.length; last = input[input.length - 1]; return out.subarray(0, n); };
}
let CALV = null; // (tests automatiques : autre liste de versets)
const CAL = { rs: null, on: false, buf: [], n: 0, key: null, floor: -60, hist: [], histN: 0, speech: 0, sil: 0, first: -1, lastSp: -1, lvl: 0, busy: false };
function calAudio(raw) {
  if (!CAL.rs) return;
  const x = CAL.rs(raw); if (!x.length) return;
  let e = 0; for (let i = 0; i < x.length; i++) e += x[i] * x[i];
  const db = 10 * Math.log10(e / x.length + 1e-10);
  // bruit de fond : niveau bas habituel des 8 dernières secondes (le 10e centile)
  CAL.hist.push(db); CAL.histN += x.length; while (CAL.histN > 16000 * 8 && CAL.hist.length > 10) { CAL.hist.shift(); CAL.histN -= x.length; }
  const srt = CAL.hist.slice().sort((p, q) => p - q); CAL.floor = srt[Math.floor(srt.length * 0.1)];
  const sp = db > Math.max(CAL.floor + 9, -58);
  const dur = x.length / 16000;
  if (CAL.on) {
    CAL.buf.push(x.slice()); CAL.n += x.length;
    if (sp) { CAL.speech += dur; CAL.sil = 0; if (CAL.first < 0) CAL.first = CAL.n - x.length; CAL.lastSp = CAL.n; } else CAL.sil += dur;
    if (CAL.speech > 0.8 && CAL.sil > 1.2 && !CAL.autoSent && !CAL.checking) checkEnd(CAL.sil > 8);
  }
  CAL.lvl += dur;
  if (CAL.lvl > 0.08) { CAL.lvl = 0; post({ t: "calLvl", db: Math.round(db), floor: Math.round(CAL.floor), sp }); }
}
async function listMsg() {
  return { t: "calList", verses: await VX.listVerses(), voice: voiceInfo(), cal: (CALV || VX.CAL_VERSES).map(([s, a]) => ({ key: s + ":" + a, w: verseWords(s, a).map(z => z[2]) })) };
}
// silence après la voix : fin du verset, ou simple respiration au milieu ? on vérifie que tout le verset a été entendu
async function checkEnd(force) {
  const key = CAL.key; CAL.checking = true;
  try {
    let done = force;
    if (!done) {
      const all = new Float32Array(CAL.n); let o = 0; for (const b of CAL.buf) { all.set(b, o); o += b.length; }
      const [s, a] = keyParts(key), units = VX.verseUnits(verseWords(s, a).map(z => z[1]));
      const v = await runCal(all.subarray(Math.max(0, CAL.first - 6400)));
      const h = VX.greedy(v.lp, v.T).ids.map(z => VX.GMAP[z]), r = Array.from(units.ids, z => VX.GMAP[z]);
      // part du verset entendue : 1 - (unités manquantes / unités attendues)
      const miss = Math.max(0, VX.editDistance(h, r) - Math.max(0, h.length - r.length));
      done = h.length >= r.length * 0.8 && miss / r.length < 0.35;
    }
    if (done && CAL.on && CAL.key === key && !CAL.autoSent) { CAL.autoSent = true; post({ t: "calAuto", key }); }
    else if (CAL.on && CAL.key === key) { CAL.sil = 0; if (!done) post({ t: "calMore" }); }
  } finally { CAL.checking = false; }
}
const keyParts = k => k.split(":").map(Number);
const verseWords = (s, a) => raw.surahs[s - 1].ayahs[a - 1].w;
// un seul passage à la fois dans le modèle (vérification de fin de verset et analyse du verset)
let runLock = Promise.resolve();
const runCal = x => { const p = runLock.then(() => VX.runVerse(calRunner(), x)); runLock = p.catch(() => {}); return p; };
function calRunner() { const r = sess.runner; return { io: r.io, reset: () => r.reset(), accept: rawAccept }; }
async function calMsg(m) {
  try {
    if (m.t === "calMic") { CAL.rs = resampler(m.rate); m.port.onmessage = e => calAudio(e.data); return; }
    if (m.t === "calStart") { Object.assign(CAL, { on: true, buf: [], n: 0, key: m.key, speech: 0, sil: 0, first: -1, lastSp: -1, autoSent: false, checking: false }); return; }
    if (m.t === "calSet") { CALV = m.list; post(await listMsg()); return; }
    if (m.t === "calAudio") { calAudio(m.data); return; }
    if (m.t === "calCancel") { CAL.on = false; CAL.buf = []; CAL.n = 0; return; }
    if (m.t === "calStop") {
      CAL.on = false;
      const key = CAL.key, all = new Float32Array(CAL.n); let o = 0; for (const b of CAL.buf) { all.set(b, o); o += b.length; }
      CAL.buf = []; CAL.n = 0;
      if (CAL.first < 0 || CAL.speech < 0.6) { post({ t: "calVerse", key, empty: true }); return; }
      const a0 = Math.max(0, CAL.first - 6400), a1 = Math.min(all.length, CAL.lastSp + 8000), x = all.slice(a0, a1);
      await processVerse(key, x); return;
    }
    if (m.t === "calList") { post(await listMsg()); return; }
    if (m.t === "calForget") { await VX.deleteVerse(m.key); post(await listMsg()); return; }
    if (m.t === "calClear") { await VX.clearVoice(); ADP = null; post(await listMsg()); return; }
    if (m.t === "calToggle") { if (ADP) { ADP.on = !!m.on; await VX.saveAdapter(ADP); } post(await listMsg()); return; }
    if (m.t === "calTrain") { await trainVoice(); return; }
    if (m.t === "calExport") { post({ t: "calZip", zip: await exportZip() }); return; }
  } catch (err) { post({ t: "calError", msg: String(err && err.message || err) }); }
}
async function processVerse(key, x) {
  const [s, a] = keyParts(key), w = verseWords(s, a), units = VX.verseUnits(w.map(z => z[1]));
  const t0 = performance.now();
  const v = await runCal(x);
  if (sess) sess.reset();
  const ms = performance.now() - t0;
  const hd = VX.greedy(v.lp, v.T).ids.map(z => VX.GMAP[z]), rf = Array.from(units.ids, z => VX.GMAP[z]);
  const per = VX.editDistance(hd, rf) / Math.max(1, rf.length);
  const dg = VX.diagnose(v.lp, v.T, units);
  const strong = dg.words.filter(z => z.items.some(i => !i.weak && i.sure >= 8));
  // un verset mal lu ou couvert par le bruit apprendrait de travers : on le garde de côté et on te le dit
  const ok = per <= 0.3 && strong.length === 0;
  const pcm = new Int16Array(x.length); for (let i = 0; i < x.length; i++) pcm[i] = Math.max(-32768, Math.min(32767, Math.round(x[i] * 32767)));
  await VX.saveVerse({ ...v, tgt: units.ids, key, dur: x.length / 16000, date: Date.now(), audio: pcm, ok, per, issues: dg.words });
  post({ t: "calVerse", key, dur: x.length / 16000, per, ok, speed: +(x.length / 16 / Math.max(1, ms)).toFixed(1), words: dg.words.map(z => ({ ...z, text: w[z.w] && w[z.w][2] })) });
}
async function trainVoice() {
  const all = (await VX.loadVerses()).filter(v => v.ok !== false).sort((p, q) => p.key < q.key ? -1 : 1);
  const min = all.reduce((t, v) => t + v.dur, 0) / 60;
  if (min < 2.5 || all.length < 8) { post({ t: "calDone", ok: false, why: "court", min }); return; }
  const val = all.filter((_, i) => i % 6 === 3), tr = all.filter((_, i) => i % 6 !== 3);
  post({ t: "calProgress", step: 0, of: 8 });
  const r = await VX.trainAdapter(tr, val, { epochs: 8, onEpoch: async (i, n) => { post({ t: "calProgress", step: i, of: n }); await new Promise(z => setTimeout(z, 0)); } });
  const base = VX.errorRate(val), after = VX.errorRate(val, r.ad);
  // on ne l'active que si elle aide vraiment sur des versets qu'elle n'a pas appris
  const on = r.epoch >= 0 && after <= base;
  ADP = { ...r.ad, on, base, after, n: all.length, min, date: Date.now(), nll0: r.baseNll, nll: r.nll };
  await VX.saveAdapter(ADP);
  post({ t: "calDone", ok: true, on, base, after, n: all.length, min, val: val.length });
}
// tes enregistrements d'étalonnage, pour les garder ou les envoyer (fichier .zip : un .wav par verset + rapport)
async function exportZip() {
  const P = await new Promise((res, rej) => { const r = indexedDB.open("rihal-voix", 1); r.onsuccess = () => { const t = r.result.transaction("versets", "readonly").objectStore("versets").getAll(); t.onsuccess = () => res(t.result); t.onerror = () => rej(t.error); }; r.onerror = () => rej(r.error); });
  const files = [], info = { app: "Rihal v14", date: new Date().toISOString(), voice: voiceInfo(), verses: [] };
  for (const p of P) {
    if (p.audio) files.push({ name: p.key.replace(":", "_") + ".wav", data: wav(p.audio) });
    info.verses.push({ key: p.key, dur: +p.dur.toFixed(2), ok: p.ok, per: p.per != null ? +p.per.toFixed(3) : null, issues: p.issues || [] });
  }
  files.push({ name: "rapport.json", data: new TextEncoder().encode(JSON.stringify(info, null, 1)) });
  return zip(files);
}
function wav(pcm) {
  const b = new ArrayBuffer(44 + pcm.length * 2), v = new DataView(b), w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, "RIFF"); v.setUint32(4, 36 + pcm.length * 2, true); w(8, "WAVEfmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, pcm.length * 2, true);
  new Int16Array(b, 44).set(pcm); return new Uint8Array(b);
}
const CRC = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = d => { let c = 0xffffffff; for (let i = 0; i < d.length; i++) c = CRC[(c ^ d[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function zip(files) { // archive .zip sans compression
  const enc = new TextEncoder(), parts = [], cen = []; let off = 0;
  for (const f of files) {
    const nm = enc.encode(f.name), c = crc32(f.data), h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint32(14, c, true); h.setUint32(18, f.data.length, true); h.setUint32(22, f.data.length, true); h.setUint16(26, nm.length, true);
    parts.push(new Uint8Array(h.buffer), nm, f.data);
    const e = new DataView(new ArrayBuffer(46));
    e.setUint32(0, 0x02014b50, true); e.setUint16(4, 20, true); e.setUint16(6, 20, true); e.setUint32(16, c, true); e.setUint32(20, f.data.length, true); e.setUint32(24, f.data.length, true); e.setUint16(28, nm.length, true); e.setUint32(42, off, true);
    cen.push(new Uint8Array(e.buffer), nm); off += 30 + nm.length + f.data.length;
  }
  const cs = cen.reduce((t, a) => t + a.length, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, cs, true); end.setUint32(16, off, true);
  return new Blob([...parts, ...cen, new Uint8Array(end.buffer)], { type: "application/zip" });
}

/* ---------- diagnostic : à la fin de chaque tentative d'un verset, quelle voyelle / quelle lettre / quel mot ---------- */
let MORPHO = null, morphoP = null;
async function morpho() {
  if (MORPHO) return MORPHO;
  if (!morphoP) morphoP = fetch("data/morpho.json?v=20").then(r => r.ok ? r.json() : null).catch(() => null);
  MORPHO = await morphoP; return MORPHO;
}
// ctx : { needStart (le verset d'avant vient d'être fini), needEnd (il enchaîne sur le suivant), nextG (début du suivant) }
// la pause entre deux versets, cherchée dans le son entre a et b (échantillons) : la dernière vraie pause (≥ 0,12 s,
// nettement plus basse que la voix), sinon le creux le plus net ; null s'il n'y en a pas.
// (la lettre est émise par le modèle un peu après le son, et le suivi peut prendre la 1re syllabe d'un verset pour la
// dernière du verset d'avant : sans cette coupe, le début du suivant se glisse dans la fenêtre, ou l'inverse)
function quietCut(a, b) {
  const h0 = Math.max(0, Math.floor(a / 160)), h1 = Math.min(EN.h - 1, Math.floor(b / 160));
  if (h1 - h0 < 4) return null;
  const at = h => { let s = 0, n = 0; for (let q = h - 1; q <= h + 1; q++) if (q >= 0 && q < EN.h && EN.h - q < EN.cap) { const v = EN.p[q % EN.cap]; if (v === v) { s += v; n++; } } return n ? 10 * Math.log10(s / n + 1e-10) : NaN; };
  const e = []; let lo = Infinity, hi = -Infinity;
  for (let h = h0; h <= h1; h++) { const v = at(h); e.push(v); if (v === v) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
  if (!(hi - lo >= 12)) return null;
  const thr = lo + Math.min(8, (hi - lo) / 3);
  let run = null, lastRun = null, bestRun = null;
  for (let i = 0; i <= e.length; i++) {
    const q = i < e.length && e[i] === e[i] && e[i] <= thr;
    if (q) { if (!run) run = [i, i]; else run[1] = i; }
    else if (run) { const len = run[1] - run[0] + 1; if (len >= 12) lastRun = run; if (!bestRun || len > bestRun[1] - bestRun[0] + 1) bestRun = run; run = null; }
  }
  const r = lastRun || bestRun; if (!r) return null;
  return (h0 + ((r[0] + r[1]) >> 1)) * 160;
}
async function diagVerse(V, ctx = {}) {
  try {
    let g0 = V.ga - 3200;
    // début : là où finissait le verset d'avant (la pause entre les deux), sinon dans la pause qui précède — le suivi
    // a pu prendre la 1re syllabe (ou le 1er mot) pour la fin du verset d'avant
    const ck = CUT.get(V.s + ":" + V.a);
    if (ck != null && ck < V.ga && V.ga - ck < 48000) g0 = Math.min(g0, ck);
    else { const qa = quietCut(Math.max(V.ga - 20000, V.prev && V.prev.gl ? V.prev.gl - 16000 : 0), V.ga); if (qa != null) g0 = Math.min(g0, qa); }
    CUT.delete(V.s + ":" + V.a);
    let g1 = V.gl + 8000;
    // fin de la séance alors que le suivi n'était pas au bout du verset (il a pu se perdre après un mot oublié) :
    // on prend tout ce qu'il a dit ensuite, jusqu'au dernier son de voix (12 s au plus)
    if (ctx.atEnd) {
      const lim = Math.min(fed, V.gl + 12 * 16000);
      let lo = Infinity, hi = -Infinity; const e = [];
      for (let g = V.ga; g < lim; g += 640) { const v = enAt(g); e.push([g, v]); if (v === v) { lo = Math.min(lo, v); hi = Math.max(hi, v); } }
      if (hi - lo >= 15) { const thr = lo + 0.35 * (hi - lo); for (let i = e.length - 1; i >= 0; i--) if (e[i][0] > V.gl && e[i][1] > thr) { g1 = Math.max(g1, e[i][0] + 6400); break; } }
    }
    // il enchaîne sur le verset suivant : on s'arrête dans la pause qui les sépare, sinon juste avant son début
    // (sinon on prendrait le début du suivant pour une fin changée). Le suivi a pu rester en arrière (perdu après un
    // oubli) : on garde alors tout ce qu'il a dit jusqu'à cette pause (12 s au plus)
    if (ctx.nextG != null) {
      const qb = quietCut(Math.max(V.ga + 8000, V.gl - 19200, ctx.nextG - 12 * 16000), ctx.nextG);
      g1 = qb != null ? (qb > g1 && qb - V.gl <= 12 * 16000 ? qb : Math.min(g1, qb)) : Math.max(V.gl + 1600, Math.min(g1, ctx.nextG - 4800));
      if (ctx.next) { CUT.set(ctx.next.s + ":" + ctx.next.a, qb != null ? qb : g1); if (CUT.size > 20) CUT.delete(CUT.keys().next().value); }
    }
    const from = Math.max(0, RING.n - RING.cap), idx = [];
    for (let n = from; n < RING.n; n++) { const k = n % RING.cap; if (RING.g[k] >= g0 && RING.g[k] <= g1) idx.push(k); }
    if (idx.length < 10) return;
    const T = idx.length, lp = new Float32Array(T * 251), en = new Float32Array(T), gs = new Float64Array(T);
    idx.forEach((k, t) => { lp.set(RING.lp.subarray(k * 251, (k + 1) * 251), t * 251); en[t] = enAt(RING.g[k]); gs[t] = RING.g[k]; });
    const nw = ayahWords(V.s, V.a).length;
    // mots jugés par cette tentative (l'écran garde ce qui avait été vu ailleurs dans le verset)
    const range = [ctx.needStart ? 0 : Math.max(0, V.w0), ctx.needEnd ? nw - 1 : Math.min(nw - 1, V.wMax)];
    const clip = audClip(gs[0] - 4800, gs[T - 1] + 4800);
    const A = { s: V.s, a: V.a, lp, T, en, gs, clip, range, needStart: ctx.needStart, needEnd: ctx.needEnd, extra: V.extra || [], rate: RATE, gen: GEN };
    // le récitateur de référence n'est pas encore prêt pour ce verset : on analysera à nouveau dès qu'il l'est
    if (REF.rec != null && !refOf(V.s, V.a)) {
      REF.att.set(V.s + ":" + V.a, { ...A, rate: cloneRate(RATE) });
      while (REF.att.size > 8) REF.att.delete(REF.att.keys().next().value);
    }
    await diagRun(A);
  } catch (err) { if (DBG) console.log("RECO diag", err); }
}
const cloneM = m => m ? Object.assign(new DUR.Median(m.n), { v: m.v.slice() }) : new DUR.Median(60);
const cloneRate = R => ({ short: cloneM(R.short), tabii: cloneM(R.tabii), tempo: cloneM(R.tempo) });
async function diagRun(A) {
  if (self.__reco.capture) self.__reco.capture.push(A); // (essais : ce que l'analyse a reçu)
  const ref = refOf(A.s, A.a);
  const r = await AN.analyze({ s: A.s, a: A.a, lp: A.lp, T: A.T, energy: A.en, rate: A.rate, needStart: A.needStart, needEnd: A.needEnd, extra: A.extra, ref, level: REF.level, debug: DBG });
  if (DBG) console.log("RECO diag", A.s + ":" + A.a, JSON.stringify(A.range), ref ? "avec le récitateur" : "sans le récitateur", A.needStart ? "début attendu" : "", A.needEnd ? "fin attendue" : "", JSON.stringify(r.words.map(z => [z.w, z.items.map(i => i.kind).join("+")])));
  // ta voix sur ce verset (seulement s'il y a quelque chose à te montrer), et où est chaque mot dedans
  let audio = null, tr = [];
  const any = r.words.length || (r.dur && r.dur.some(x => x.verdict !== "ok"));
  if (any && A.clip && r.wf) {
    const c0 = A.clip.g0, n = A.clip.pcm.length, T = A.T, gs = A.gs;
    const ws = r.wf.map(f => { if (!f) return null; const a = Math.max(0, Math.round(gs[Math.max(0, f[0] - 6)] - c0)), b = Math.min(n, Math.round(gs[Math.min(T - 1, f[1] + 4)] + FRAME - c0)); return b - a >= 1600 ? [a, b] : null; });
    const pcm = A.clip.pcm.slice(); audio = { pcm, sr: 16000, ws }; tr = [pcm.buffer];
  }
  post({ t: "diag", s: A.s, a: A.a, words: r.words, dur: r.dur, aw: r.aw, pz: r.pz, range: A.range, ref: r.ref, tempo: r.tempo, audio, gen: A.gen }, tr);
}
