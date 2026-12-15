/* Rihal — onglet Arabe : la méthode de Médine leçon par leçon.
   Leçons (fiche récap + mots + prof IA sur la leçon), Cartes (image → mot arabe, répétition espacée façon Anki),
   Assistant (conversation, cours, vocabulaire, exercices). Tome 1 : contenu écrit pour Rihal (data/medine.js) ;
   tomes 2 et 3 : fiche et mots préparés par l'IA (Gemini, clé gratuite), gardés sur l'appareil, à vérifier. */
(() => {
const { $, el, elr, arGet, arSet, AR_ACTS } = window.RihalUI;
const MD = window.MEDINE || { 1: [], SVG: {}, TOMES: { 1: 23, 2: 31, 3: 34 } };
const NT = MD.TOMES || { 1: 23, 2: 31, 3: 34 };
const IA_LS = "rihal_medine_ia_v1", FC_LS = "rihal_cartes_v1";
const MIN = 60000, DAYMS = 864e5;
const today0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
const dueDay = n => today0() + n * DAYMS + 4 * 3600e3; // (le jour voulu, dès 4 h du matin)
const dayKey = () => { const d = new Date(); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); };
const ar = (tag, cls, txt) => { const e = el(tag, cls, txt); e.dir = "rtl"; e.lang = "ar"; return e; };

/* ---------- genre des mots : masculin / féminin (les adjectifs, eux, s'accordent) ---------- */
const G_TAG = { m: ["m", "masculin"], f: ["f", "féminin"], mf: ["m/f", "masculin ou féminin"], adj: ["adj", "adjectif"] };
(() => {
  const s = document.createElement("style");
  s.textContent = `.g-tag{position:absolute;top:7px;left:7px;font:700 10.5px/1 var(--f-ui);padding:3px 5px;border-radius:6px}
.g-m{color:#2563eb;background:#e6eeff}.g-f{color:#c92a63;background:#fbe6ee}.g-mf{color:#7c3aed;background:#efe7fe}.g-adj{color:var(--muted);background:#ececef}
.gl-m{color:#2563eb}.gl-f{color:#c92a63}.gl-mf{color:#7c3aed}.gl-adj{color:var(--muted)}
@media (prefers-color-scheme: dark){.g-m{color:#8ab4ff;background:#1f2b45}.g-f{color:#ff8ab4;background:#45202f}.g-mf{color:#c4a5ff;background:#2f2648}.g-adj{background:#2c2c2e}.gl-m{color:#8ab4ff}.gl-f{color:#ff8ab4}.gl-mf{color:#c4a5ff}}
.g-line{font-size:14px;color:var(--muted);display:flex;flex-wrap:wrap;gap:2px 12px;justify-content:center;align-items:baseline;text-align:center}.g-u{white-space:nowrap}
.g-line b{font-weight:700}.g-line .g-ar{font-family:var(--f-ar);font-size:19px;color:var(--ink);line-height:1.5}
.mini.has-g .mini-txt{padding-top:14px}.mini .g-line{display:none;font-size:11.5px}.mini.open .g-line{display:flex}.mini .g-line .g-ar{font-size:15px}`;
  document.head.appendChild(s);
})();
// petite étiquette dans le coin d'un mot
function genreTag(v) { const g = G_TAG[v.g]; if (!g) return null; const t = el("span", "g-tag g-" + v.g, g[0]); t.title = g[1]; return t; }
// la ligne complète : « masculin   au féminin : طَبِيبَةٌ », « adjectif   masc. كَبِيرٌ   fém. كَبِيرَةٌ »
function genreLine(v) {
  const g = G_TAG[v.g]; if (!g) return null;
  const d = el("div", "g-line"); d.appendChild(el("b", "gl-" + v.g, g[1]));
  const unit = (lab, w) => { const u = el("span", "g-u", lab + " "); u.appendChild(ar("span", "g-ar", w)); d.appendChild(u); };
  if (v.g === "adj") { const [ms, fs] = v.fm || [v.a, v.x]; if (fs) { unit("masc.", ms); unit("fém.", fs); } }
  else if (v.x) unit(v.g === "f" ? "au masculin :" : "au féminin :", v.x);
  else if (v.g === "mf") d.appendChild(el("span", "g-u", "(les deux se disent)"));
  return d;
}

/* ---------- contenu des leçons ---------- */
const iaGet = () => { try { return JSON.parse(localStorage.getItem(IA_LS)) || {}; } catch (_) { return {}; } };
const iaSet = o => { try { localStorage.setItem(IA_LS, JSON.stringify(o)); } catch (_) {} };
function lesson(t, n) {
  const st = (MD[t] || []).find(x => x.n === n);
  if (st) return { ...st, src: "rihal" };
  const g = iaGet()[t + ":" + n];
  return g ? { ...g, n, src: "ia" } : null;
}
const cardId = (t, n, v) => `${t}:${n}:${v.a}`;
// les cartes « en jeu » : toutes les leçons jusqu'à celle où il en est (les tomes d'avant en entier)
function poolUpTo(o) {
  const out = [];
  for (let t = 1; t <= o.tome; t++) {
    const max = t < o.tome ? NT[t] : Math.max(1, Math.min(NT[t], o.lessons[t] || 1));
    for (let n = 1; n <= max; n++) { const L = lesson(t, n); if (L) L.v.forEach(v => out.push({ id: cardId(t, n, v), t, n, v })); }
  }
  return out;
}
const poolOf = (t, n) => { const L = lesson(t, n); return L ? L.v.map(v => ({ id: cardId(t, n, v), t, n, v })) : []; };

/* ---------- répétition espacée (comme Anki : à revoir / difficile / correct / facile) ---------- */
const fcGet = () => { try { const o = JSON.parse(localStorage.getItem(FC_LS)) || {}; o.c = o.c || {}; o.opt = { nd: 10, rev: false, voice: true, ...(o.opt || {}) }; o.day = o.day || { d: "", n: 0 }; return o; } catch (_) { return { c: {}, opt: { nd: 10, rev: false, voice: true }, day: { d: "", n: 0 } }; } };
const fcSet = o => { IMODE = null; try { localStorage.setItem(FC_LS, JSON.stringify(o)); } catch (_) {} };
const STEPS = [1, 10]; // minutes, pour une carte nouvelle
function grade(st, g, now = Date.now()) {
  const s = st ? { ...st } : { s: "new", step: 0, ef: 2.5, iv: 0, lapses: 0, reps: 0 };
  s.reps = (s.reps || 0) + 1; s.last = now;
  if (s.s !== "rev") {
    if (g === 0) { s.s = "learn"; s.step = 0; s.due = now + STEPS[0] * MIN; }
    else if (g === 1) { s.s = "learn"; s.due = now + (s.step ? 10 : 6) * MIN; }
    else if (g === 2) {
      s.step = (s.step || 0) + 1;
      if (s.step >= STEPS.length) { s.s = "rev"; s.iv = s.lapsed ? Math.max(1, s.iv) : 1; s.lapsed = false; s.due = dueDay(s.iv); }
      else { s.s = "learn"; s.due = now + STEPS[s.step] * MIN; }
    } else { s.s = "rev"; s.iv = s.lapsed ? Math.max(2, s.iv) : 4; s.lapsed = false; s.due = dueDay(s.iv); }
  } else {
    if (g === 0) { s.lapses = (s.lapses || 0) + 1; s.ef = Math.max(1.3, s.ef - 0.2); s.iv = Math.max(1, Math.round(s.iv * 0.5)); s.s = "learn"; s.step = 1; s.lapsed = true; s.due = now + 10 * MIN; }
    else if (g === 1) { s.ef = Math.max(1.3, s.ef - 0.15); s.iv = Math.max(s.iv + 1, Math.round(s.iv * 1.2)); s.due = dueDay(s.iv); }
    else if (g === 2) { s.iv = Math.max(s.iv + 1, Math.round(s.iv * s.ef)); s.due = dueDay(s.iv); }
    else { s.ef = s.ef + 0.15; s.iv = Math.max(s.iv + 2, Math.round(s.iv * s.ef * 1.3)); s.due = dueDay(s.iv); }
  }
  return s;
}
function ivText(st, g) {
  const now = Date.now(), d = grade(st, g, now).due - now;
  if (d < 50 * MIN) return `${Math.max(1, Math.round(d / MIN))} min`;
  const j = Math.max(1, Math.round((grade(st, g, now).due - dueDay(0)) / DAYMS));
  return j < 30 ? `${j} j` : j < 365 ? `${Math.round(j / 30)} mois` : `${(j / 365).toFixed(1).replace(".", ",")} an`;
}
// cartes du jour : celles à revoir (échéance passée), puis les nouvelles dans l'ordre des leçons (quota par jour)
function counts(pool, o) {
  let fresh = 0;
  for (const c of pool) if (!o.c[c.id]) fresh++;
  const learned = Object.keys(o.c).filter(id => !id.endsWith("|r") && o.c[id].s === "rev" && o.c[id].iv >= 21).length;
  return { learned, fresh, total: pool.length };
}
// une carte = image → arabe ; et, si demandé, aussi arabe → image
const ids = (c, o) => o.opt.rev ? [c.id, c.id + "|r"] : [c.id];

/* ---------- révision du jour : toutes les cartes à revoir aujourd'hui ----------
   Quelle que soit la leçon ou le tome (aussi les cartes vues depuis la page d'une leçon, même plus loin que
   « j'en suis à la leçon »), puis les nouvelles du jour. */
const endOfDay = () => today0() + DAYMS + 4 * 3600e3;
const isDue = (st, now, end) => (st.s === "learn" && st.due <= now + 20 * MIN) || (st.s === "rev" && st.due <= end);
function cardFromId(id, memo) {
  const r = id.endsWith("|r"), base = r ? id.slice(0, -2) : id;
  const i1 = base.indexOf(":"), i2 = base.indexOf(":", i1 + 1); if (i1 < 0 || i2 < 0) return null;
  const t = +base.slice(0, i1), n = +base.slice(i1 + 1, i2), a = base.slice(i2 + 1), k = t + ":" + n;
  if (!memo.has(k)) memo.set(k, lesson(t, n));
  const L = memo.get(k), v = L && L.v.find(x => x.a === a);
  return v ? { id, t, n, v, r } : null;
}
function dueCards(o) {
  const now = Date.now(), end = endOfDay(), memo = new Map(), out = [];
  for (const id in o.c) {
    if (id.endsWith("|r") && !o.opt.rev) continue;
    if (!isDue(o.c[id], now, end)) continue;
    const c = cardFromId(id, memo); if (c) out.push(c);
  }
  return out.sort((a, b) => o.c[a.id].due - o.c[b.id].due);
}
// les nouvelles du jour (le quota), dans l'ordre des leçons : d'abord les mots en image, puis ceux à trouver dans une phrase
function freshCards(o, pool, all) {
  const fresh = [];
  for (const c of pool) for (const id of ids(c, o)) if (!o.c[id]) fresh.push({ ...c, id, r: id.endsWith("|r") });
  const doneNew = o.day.d === dayKey() ? o.day.n : 0;
  const nNew = all ? fresh.length : Math.max(0, o.opt.nd - doneNew) * (o.opt.rev ? 2 : 1);
  const rank = c => (c.t * 100 + c.n) * 4 + (c.r ? 3 : hasImg(c.v) ? 0 : c.v.c ? 1 : 2);
  return fresh.map((c, i) => [c, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(x => x[0]).slice(0, nNew);
}
function dayStats() {
  const o = fcGet(), pool = poolUpTo(arGet()), due = dueCards(o);
  const freshWords = pool.filter(c => !o.c[c.id]).length, doneNew = o.day.d === dayKey() ? o.day.n : 0;
  const nNew = Math.min(freshWords, Math.max(0, o.opt.nd - doneNew));
  const done = o.day.d === dayKey() ? (o.day.rv || 0) : 0;
  const next = Object.values(o.c).filter(s => s.due > Date.now()).sort((a, b) => a.due - b.due)[0] || null;
  return { o, pool, due, nNew, freshWords, done, next };
}
function whenTxt(t) {
  const d = t - Date.now();
  if (d < 50 * MIN) return `dans ${Math.max(1, Math.round(d / MIN))} min`;
  if (t < endOfDay() - 4 * 3600e3) return "plus tard aujourd'hui";
  const j = Math.max(1, Math.round((t - dueDay(0)) / DAYMS));
  return j === 1 ? "demain" : `dans ${j} jours`;
}
// pastille sur l'onglet Arabe : le nombre de cartes à revoir
function arBadge() {
  try {
    const a = document.querySelector('.tab[data-tab="arabe"]'); if (!a) return;
    const n = dueCards(fcGet()).length; let b = a.querySelector(".tab-badge");
    if (!n) { if (b) b.remove(); return; }
    if (!b) { b = el("span", "tab-badge"); a.appendChild(b); }
    b.textContent = n > 99 ? "99+" : String(n); b.setAttribute("aria-label", `${n} cartes d'arabe à revoir`);
  } catch (_) {}
}

/* ---------- images : vraie photo quand c'est possible, sinon émoji (si l'appareil l'a) ou petit dessin ----------
   Photo : celle de l'article Wikipédia qui montre la chose (data/images.js pour le tome 1 ; pour les tomes 2 et 3, l'IA
   donne l'article). Seulement des images libres de droits (Wikimedia Commons). Chaque carte peut changer d'image :
   recherche sur Wikipédia et Wikimedia Commons. Les choix et les adresses sont gardés sur l'appareil, les photos
   restent en cache pour marcher hors ligne. */
const emo = new Map();
function emojiOk(str) {
  if (emo.has(str)) return emo.get(str);
  let ok = true;
  try {
    const parts = window.Intl && Intl.Segmenter ? [...new Intl.Segmenter("fr", { granularity: "grapheme" }).segment(str)].map(x => x.segment) : Array.from(str);
    const cv = document.createElement("canvas"); cv.width = cv.height = 44;
    const x = cv.getContext("2d", { willReadFrequently: true }); x.font = "32px sans-serif"; x.textBaseline = "top";
    const ref = x.measureText("😀").width || 32;
    for (const g of parts) {
      if (!g.trim()) continue;
      if (x.measureText(g).width > ref * 1.45) { ok = false; break; } // séquence inconnue : affichée en plusieurs morceaux
      if ("⬛⬜".includes(g)) continue; // (noir et blanc par nature)
      x.clearRect(0, 0, 44, 44); x.fillText(g, 2, 2);
      // un vrai dessin : de la couleur, ou au moins plein de nuances (un émoji gris, comme la cuillère) ; un carré
      // vide ou noir uni = l'appareil n'a pas cet émoji
      const d = x.getImageData(0, 0, 44, 44).data; let color = 0; const lv = new Array(16).fill(0);
      for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 60) { if (Math.abs(d[i] - d[i + 1]) > 28 || Math.abs(d[i + 1] - d[i + 2]) > 28) color++; lv[(d[i] + d[i + 1] + d[i + 2]) / 48 | 0]++; }
      if (color < 20 && lv.filter(n => n >= 3).length < 5) { ok = false; break; }
    }
  } catch (_) {}
  emo.set(str, ok); return ok;
}
const IMG_LS = "rihal_img_v1", IMG_T = window.MEDINE_IMG || {}, IMG_K = window.MEDINE_PICTO || {};
let IMGDB = null, IMODE = null; // (lus une fois : appelés pour chaque carte)
const imgDb = () => IMGDB || (IMGDB = (() => { try { const o = JSON.parse(localStorage.getItem(IMG_LS)) || {}; o.t = o.t || {}; o.p = o.p || {}; o.u = o.u || {}; return o; } catch (_) { return { t: {}, p: {}, u: {} }; } })());
const imgSave = o => { IMGDB = o; try { localStorage.setItem(IMG_LS, JSON.stringify(o)); } catch (_) {} };
// les images des cartes : "picto" (pictogrammes ARASAAC, faits pour montrer le sens d'un mot), "photo" (Wikipédia), "emoji"
const imgMode = () => IMODE || (IMODE = (() => { const o = fcGet().opt; return ["picto", "photo", "emoji"].includes(o.img) ? o.img : o.photo === false ? "emoji" : "picto"; })());
const titleOf = v => v.w || IMG_T[v.a] || "";
const userPick = v => imgDb().u[v.a] || null; // { u, f, src } image choisie, { e: 1 } garder l'émoji, { x: 1 } pas d'image
const graphemes = s => window.Intl && Intl.Segmenter ? [...new Intl.Segmenter("fr", { granularity: "grapheme" }).segment(s)].map(x => x.segment) : Array.from(s);
// drapeaux, nombres, couleurs : l'émoji montre déjà exactement le sens
const keepEmoji = s => /[\u{1F1E6}-\u{1F1FF}]/u.test(s) || /⃣|🔟/u.test(s) || /^[🟥🟦🟩🟨🟧🟪🟫⬛⬜]+$/u.test(s);
// le mot en français pour chercher : « bureau (meuble) » → « bureau », « l'œil » → « œil »
const frTerm = f => (f || "").replace(/\(.*?\)/g, "").split(/[,;]/)[0].replace(/^\s*(?:(?:les?|la|une?|des)\s+|l['’])/i, "").trim();
const NUMW = { des: 3, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10 };
// le pictogramme d'un mot : « fr:maison », « en:desk », « fr!:infirmière » (seulement le mot exact), « …*3 » (3 fois : un pluriel)
function kwOf(v) {
  if (!v.i) return ""; // (les mots qu'on ne dessine pas gardent leur phrase à trou)
  const o = IMG_K[v.a]; if (o) return o === "keep" ? "" : o;
  if (!v.i.startsWith("svg:") && keepEmoji(v.i)) return "";
  if (v.w) return "en:" + v.w.replace(/\s*\(.*?\)\s*/g, " ").trim().toLowerCase(); // (tomes 2 et 3 : le mot donné par l'IA)
  const f = (v.f || "").trim(), m = f.match(/^(des|deux|trois|quatre|cinq|six|sept|huit|neuf|dix)\s+([^,(]+)/i);
  if (m && !v.i.startsWith("svg:") && graphemes(v.i).length >= 2) return `fr:${m[2].trim().replace(/s$/, "")}*${NUMW[m[1].toLowerCase()]}`;
  const t = frTerm(f); return t ? "fr:" + t : "";
}
const parseKw = kw => { const m = (kw || "").match(/^(fr|en)(!?):(.+?)(?:\*(\d+))?$/); return m ? { lang: m[1], exact: !!m[2], term: m[3].trim(), n: m[4] ? Math.min(6, +m[4]) : 1, key: `${m[1]}${m[2]}:${m[3].trim()}` } : null; };
const PICTO = id => `https://static.arasaac.org/pictograms/${id}/${id}_500.png`;
// l'image de ce mot, si on la connaît déjà (sinon null : l'émoji en attendant)
function imgOf(v) {
  const mode = imgMode(); if (mode === "emoji") return null;
  const db = imgDb(), p = db.u[v.a];
  if (p) return p.u ? { n: 1, src: "wiki", ...p } : null;
  if (mode === "picto") { const P = parseKw(kwOf(v)), r = P && db.p[P.key]; return r && r.id ? { u: PICTO(r.id), f: String(r.id), n: P.n, src: "arasaac" } : null; }
  const t = titleOf(v), r = t && db.t[t];
  return r && r.u ? { ...r, n: 1, src: "wiki" } : null;
}
const hasEmoji = v => !!v.i && (v.i.startsWith("svg:") ? !!MD.SVG[v.i.slice(4)] : emojiOk(v.i));
const hasImg = v => { const p = userPick(v); if (p && p.x) return false; return !!imgOf(v) || hasEmoji(v); };
// ARASAAC (arasaac.org) : d'abord le mot exact, sinon la recherche ; jamais d'image marquée violente ou sexuelle
async function arasaacList(lang, term, how) {
  const r = await fetch(`https://api.arasaac.org/v1/pictograms/${lang}/${how}/${encodeURIComponent(term)}`);
  if (r.status === 404) return [];
  if (!r.ok) throw new Error("HTTP " + r.status);
  const j = await r.json(); return (Array.isArray(j) ? j : []).filter(p => p && p._id && !p.sex && !p.violence);
}
const normFr = s => (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/œ/g, "oe").trim();
const exactOf = (list, term) => list.find(p => (p.keywords || []).some(k => normFr(k.keyword) === normFr(term) || normFr(k.plural) === normFr(term)));
async function arasaacFind(P) {
  let list = await arasaacList(P.lang, P.term, "bestsearch"), hit = exactOf(list, P.term) || list[0];
  if (!hit && !P.exact) { list = await arasaacList(P.lang, P.term, "search"); hit = exactOf(list, P.term) || list[0]; }
  return hit ? hit._id : null;
}
const pWait = new Map(), pQ = []; let pRun = 0;
function needPicto(kw) {
  const P = parseKw(kw); if (!P) return Promise.resolve(null);
  const r = imgDb().p[P.key], done = id => id ? { u: PICTO(id), f: String(id), n: P.n, src: "arasaac" } : null;
  if (r && (r.id || Date.now() - (r.at || 0) < 30 * DAYMS)) return Promise.resolve(done(r.id));
  return new Promise(res => { if (!pWait.has(P.key)) { pWait.set(P.key, []); pQ.push(P); pPump(); } pWait.get(P.key).push(id => res(done(id))); });
}
function pPump() {
  while (pRun < 5 && pQ.length) {
    const P = pQ.shift(); pRun++;
    arasaacFind(P).then(id => { const db = imgDb(); db.p[P.key] = id ? { id, at: Date.now() } : { x: 1, at: Date.now() }; imgSave(db); return id; }, () => null) // (hors ligne : on réessaiera)
      .then(id => { (pWait.get(P.key) || []).forEach(f => f(id)); pWait.delete(P.key); pRun--; pPump(); });
  }
}
// Wikipédia (le mode « photos ») : la photo principale de l'article, par lots
const WP = (lang, q) => `https://${lang}.wikipedia.org/w/api.php?` + new URLSearchParams({ action: "query", format: "json", origin: "*", ...q });
let tQueue = new Set(), tTimer = null; const tWait = new Map();
function needTitle(t) {
  const r = imgDb().t[t];
  if (r && (r.u || Date.now() - (r.at || 0) < 30 * DAYMS)) return Promise.resolve(r.u ? r : null);
  return new Promise(res => { if (!tWait.has(t)) tWait.set(t, []); tWait.get(t).push(res); tQueue.add(t); if (!tTimer) tTimer = setTimeout(flushTitles, 40); });
}
async function pageImages(titles) {
  const r = await fetch(WP("en", { prop: "pageimages", piprop: "thumbnail|name", pithumbsize: 500, pilicense: "free", redirects: 1, titles: titles.join("|") }));
  if (!r.ok) throw new Error("HTTP " + r.status);
  const q = (await r.json()).query || {}, fwd = new Map(), byT = {};
  (q.normalized || []).concat(q.redirects || []).forEach(x => fwd.set(x.from, x.to));
  Object.values(q.pages || {}).forEach(p => { byT[p.title] = p; });
  const out = {};
  for (const t of titles) { let x = t; for (let k = 0; k < 3 && fwd.has(x); k++) x = fwd.get(x); const p = byT[x]; out[t] = p && p.thumbnail && p.pageimage ? { u: p.thumbnail.source, f: p.pageimage } : { x: 1 }; }
  return out;
}
async function flushTitles() {
  const all = [...tQueue]; tQueue = new Set(); tTimer = null;
  for (let i = 0; i < all.length; i += 40) {
    const part = all.slice(i, i + 40);
    let got = null; try { got = await pageImages(part); } catch (_) {}
    const db = imgDb();
    for (const t of part) { const r = got && got[t]; if (r) db.t[t] = { ...r, at: Date.now() }; (tWait.get(t) || []).forEach(f => f(r && r.u ? r : null)); tWait.delete(t); }
    imgSave(db);
  }
}
// l'image automatique d'un mot (promesse), selon le mode
function needImg(v) {
  const mode = imgMode();
  if (mode === "picto") { const kw = kwOf(v); return kw ? needPicto(kw) : Promise.resolve(null); }
  if (mode === "photo") { const t = titleOf(v); return t ? needTitle(t).then(r => r ? { ...r, n: 1, src: "wiki" } : null) : Promise.resolve(null); }
  return Promise.resolve(null);
}
// on charge les images de la séance à l'avance (elles restent en cache)
function preload(u) { try { const im = new Image(); im.crossOrigin = "anonymous"; im.src = u; } catch (_) {} }
function warmPhotos(vs) {
  if (imgMode() === "emoji" || !navigator.onLine) return;
  const db = imgDb();
  vs.forEach(v => { const p = db.u[v.a]; if (p) { if (p.u) preload(p.u); return; } needImg(v).then(r => r && preload(r.u)); });
}
function emojiInto(box, v) {
  box.textContent = ""; box.classList.remove("ph", "pc", "multi", "m2", "m3", "m4", "m5", "m6", "n1", "n2", "n3", "n5"); box.dataset.src = "";
  if (!v.i) { box.appendChild(el("span", "fc-noimg", v.f)); return; }
  if (v.i.startsWith("svg:")) { box.innerHTML = MD.SVG[v.i.slice(4)] || ""; return; }
  box.textContent = v.i;
  const n = graphemes(v.i).length;
  box.classList.add(n >= 5 ? "n5" : n >= 3 ? "n3" : n === 2 ? "n2" : "n1");
}
// une image d'un autre site : demandée « cors » (pour la garder hors ligne), sinon normalement, sinon fail()
function wmImg(u, alt, fail, lazy) {
  const mk = cors => {
    const im = new Image(); im.alt = alt || ""; im.decoding = "async"; if (lazy) im.loading = "lazy"; if (cors) im.crossOrigin = "anonymous";
    im.onerror = () => { if (!im.isConnected) return; if (cors) im.replaceWith(mk(false)); else fail(im); };
    im.src = u; return im;
  };
  return mk(true);
}
function picInto(box, p, v) {
  box.textContent = ""; box.classList.remove("n1", "n2", "n3", "n5", "pc", "multi", "m2", "m3", "m4", "m5", "m6"); box.classList.add("ph");
  if (p.src === "arasaac") box.classList.add("pc");
  const n = Math.max(1, Math.min(6, p.n || 1)); if (n > 1) box.classList.add("multi", "m" + n); // (un pluriel : le dessin plusieurs fois)
  let failed = false; const fail = () => { if (failed) return; failed = true; emojiInto(box, hasEmoji(v) ? v : { ...v, i: "" }); };
  for (let k = 0; k < n; k++) box.appendChild(wmImg(p.u, v.f, fail));
  box.dataset.src = p.src || ""; box.dataset.f = p.f || "";
}
function imgEl(v, cls) {
  const box = el("div", "fc-img" + (cls ? " " + cls : ""));
  const p = imgOf(v);
  if (p) { picInto(box, p, v); return box; }
  emojiInto(box, v);
  if (!userPick(v)) needImg(v).then(r => { if (r && box.isConnected && !box.classList.contains("ph")) picInto(box, r, v); });
  return box;
}
async function wpSearch(lang, term) {
  if (!term) return [];
  const r = await fetch(WP(lang, { generator: "search", gsrsearch: term, gsrnamespace: 0, gsrlimit: 10, prop: "pageimages", piprop: "thumbnail|name", pithumbsize: 500, pilicense: "free" }));
  const q = (await r.json()).query || {};
  return Object.values(q.pages || {}).filter(p => p.thumbnail && p.pageimage).sort((a, b) => a.index - b.index).map(p => ({ u: p.thumbnail.source, f: p.pageimage, t: p.title, src: "wiki" }));
}
async function commonsSearch(term) {
  if (!term) return [];
  const r = await fetch("https://commons.wikimedia.org/w/api.php?" + new URLSearchParams({ action: "query", format: "json", origin: "*", generator: "search", gsrsearch: term + " filetype:bitmap", gsrnamespace: 6, gsrlimit: 14, prop: "imageinfo", iiprop: "url", iiurlwidth: 500 }));
  const q = (await r.json()).query || {};
  return Object.values(q.pages || {}).filter(p => p.imageinfo && p.imageinfo[0] && p.imageinfo[0].thumburl).sort((a, b) => a.index - b.index).map(p => ({ u: p.imageinfo[0].thumburl, f: p.title.replace(/^File:/, ""), t: "Commons", src: "wiki" }));
}
async function pictoSearch(lang, term) {
  if (!term) return [];
  const [a, b] = await Promise.all([arasaacList(lang, term, "bestsearch").catch(() => []), arasaacList(lang, term, "search").catch(() => [])]);
  const seen = new Set(), out = [];
  [...a, ...b].forEach(p => { if (seen.has(p._id)) return; seen.add(p._id); out.push({ u: PICTO(p._id), f: String(p._id), t: ((p.keywords || [])[0] || {}).keyword || "", src: "arasaac" }); });
  return out;
}
// choisir l'image d'une carte : d'abord des pictogrammes, puis des photos
function pickImage(v, done) {
  const ov = el("div", "sheet ip"); ov.style.zIndex = "45";
  const card = el("div", "sheet-card"); card.setAttribute("role", "dialog");
  const head = el("div", "sheet-head"); head.appendChild(el("h2", null, "Choisir l'image"));
  const x = el("button", "icon-btn"); x.setAttribute("aria-label", "Fermer"); x.innerHTML = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="m6.4 5 5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4z"/></svg>'; head.appendChild(x);
  const body = el("div", "sheet-body");
  card.append(head, body); ov.appendChild(card); document.body.appendChild(ov);
  const close = () => ov.remove();
  x.onclick = close; ov.onclick = e => { if (e.target === ov) close(); };
  const P0 = parseKw(kwOf(v));
  const save = val => { const db = imgDb(); if (val) db.u[v.a] = val; else delete db.u[v.a]; imgSave(db); if (val && val.u) preload(val.u); close(); if (done) done(); };
  const wd = el("div", "ip-word"); wd.appendChild(ar("b", null, v.a)); wd.appendChild(el("span", null, v.f)); body.appendChild(wd);
  const form = el("form", "ip-q"); const q = el("input", "lv-q"); q.type = "search"; q.placeholder = "Chercher (en français ou en anglais)"; q.value = frTerm(v.f);
  const go = el("button", "btn primary", "Chercher"); form.append(q, go); body.appendChild(form);
  const msg = el("p", "group-f", ""); body.appendChild(msg);
  const gh1 = el("div", "group-h", "Pictogrammes"), grid1 = el("div", "ip-grid pc"), gh2 = el("div", "group-h", "Photos"), grid2 = el("div", "ip-grid");
  body.append(gh1, grid1, gh2, grid2);
  const opts = el("div", "ip-opts");
  if (hasEmoji(v)) { const b = el("button", "btn", v.i.startsWith("svg:") ? "Garder le dessin" : "Garder l'émoji " + v.i); b.onclick = () => save({ e: 1 }); opts.appendChild(b); }
  if (v.c) { const b = el("button", "btn", "Pas d'image (phrase à trou)"); b.onclick = () => save({ x: 1 }); opts.appendChild(b); }
  if (userPick(v)) { const b = el("button", "btn ghost", "Revenir au choix de Rihal"); b.onclick = () => save(null); opts.appendChild(b); }
  body.appendChild(opts);
  body.appendChild(el("p", "group-f", "Pictogrammes : Sergio Palao, ARASAAC (arasaac.org), gouvernement d'Aragon, licence CC BY-NC-SA. Photos libres de droits de Wikipédia et Wikimedia Commons. Ton choix est gardé sur cet appareil."));
  const cur = imgOf(v);
  const thumb = (z, grid) => {
    const b = el("button", "ip-th" + (z.src === "arasaac" ? " pc" : "") + (cur && cur.u === z.u ? " on" : ""));
    b.appendChild(wmImg(z.u, z.t, () => b.remove(), true)); if (z.t) b.appendChild(el("span", null, z.t));
    b.onclick = () => save({ u: z.u, f: z.f, src: z.src, n: z.src === "arasaac" && P0 ? P0.n : 1 });
    grid.appendChild(b);
  };
  let run = 0;
  const search = async (fr, en) => {
    const my = ++run; grid1.textContent = ""; grid2.textContent = ""; msg.textContent = "Recherche…";
    if (!navigator.onLine) { msg.textContent = "Il faut internet pour chercher des images."; return; }
    const rs = await Promise.allSettled([pictoSearch("fr", fr), en && en !== fr ? pictoSearch("en", en) : Promise.resolve([]), wpSearch("fr", fr), wpSearch("en", en || fr), commonsSearch(en || fr)]);
    if (my !== run) return;
    const [pf, pe, wf, we, cm] = rs.map(r => r.status === "fulfilled" ? r.value : []);
    const seen = new Set(), uniq = l => l.filter(z => !seen.has(z.u) && seen.add(z.u));
    const pics = uniq([...pf, ...pe]).slice(0, 24), photos = [];
    for (let i = 0; i < 12; i++) [wf[i], we[i]].forEach(z => { if (z && !seen.has(z.u)) { seen.add(z.u); photos.push(z); } });
    uniq(cm).forEach(z => photos.push(z));
    pics.forEach(z => thumb(z, grid1)); photos.slice(0, 18).forEach(z => thumb(z, grid2));
    gh1.hidden = !pics.length; gh2.hidden = !photos.length;
    msg.textContent = pics.length + photos.length ? "Touche l'image qui montre le mieux le sens du mot." : rs.every(r => r.status === "rejected") ? "Pas de réponse : vérifie ta connexion." : "Rien trouvé. Essaie un autre mot (en anglais, c'est parfois mieux).";
  };
  form.onsubmit = e => { e.preventDefault(); const t = q.value.trim(); if (t) search(t, t); };
  search(P0 && P0.lang === "fr" ? P0.term : frTerm(v.f), P0 && P0.lang === "en" ? P0.term : (titleOf(v) || "").replace(/\s*\(.*?\)/g, ""));
}
const creditOf = p => p && p.src === "arasaac" ? ["Picto ARASAAC", "https://arasaac.org"] : p && p.f ? ["Photo Wikimedia", "https://commons.wikimedia.org/wiki/File:" + encodeURIComponent(String(p.f).replace(/ /g, "_"))] : null;

/* ---------- voix arabe de l'appareil ---------- */
let arVoice = null;
function speakAr(t) {
  try {
    const s = window.speechSynthesis; if (!s || !t) return;
    s.cancel();
    const u = new SpeechSynthesisUtterance(t.replace(/…/g, " ")); u.lang = "ar-SA"; u.rate = 0.8;
    arVoice = arVoice || s.getVoices().find(v => /^ar/i.test(v.lang)) || null;
    if (arVoice) u.voice = arVoice;
    s.speak(u);
  } catch (_) {}
}
try { if (window.speechSynthesis) speechSynthesis.onvoiceschanged = () => { arVoice = null; }; } catch (_) {}
const filled = v => v.c ? v.c.replace("…", v.a) : "";

/* ---------- l'onglet ---------- */
function renderArabe() {
  const v = $("arabe"); v.textContent = "";
  const m = location.hash.match(/^#arabe\/(\d)\/(\d+)$/);
  if (m && NT[+m[1]] && +m[2] >= 1 && +m[2] <= NT[+m[1]]) { lessonPage(v, +m[1], +m[2]); return; }
  const o = arGet(); o.seg = o.seg || "lecons";
  const head = el("header", "lt"); const hl = el("div"); hl.appendChild(el("h1", null, "Arabe")); hl.appendChild(el("p", "lt-sub", "Méthode de Médine : comprends, retiens, parle.")); head.appendChild(hl); head.appendChild(ar("span", "lt-ar", "العَرَبِيَّة")); v.appendChild(head);
  dailyBox(v); arBadge();
  const seg = el("div", "seg ar-seg");
  [["lecons", "Leçons"], ["cartes", "Cartes"], ["ecrit", "Écrit"], ["ia", "Assistant"]].forEach(([k, lab]) => { const b = el("button", k === o.seg ? "on" : null, lab); b.onclick = () => { o.seg = k; arSet(o); renderArabe(); }; seg.appendChild(b); });
  v.appendChild(seg);
  if (o.seg === "cartes") cardsView(v, o); else if (o.seg === "ia") iaView(v, o);
  else if (o.seg === "ecrit") { if (window.RihalEcrit) window.RihalEcrit.view(v, o); } else lessonsView(v, o);
}
window.renderArabe = renderArabe;

function dailyBox(v) {
  const k = dayStats(), todo = k.due.length + k.nNew;
  const box = el("div", "ar-daily" + (todo ? " todo" : " ok"));
  const top = el("div", "ard-top");
  const tl = el("div", "c-main"); tl.appendChild(el("b", null, "Révision du jour"));
  tl.appendChild(el("span", null, todo ? (k.due.length ? "D'abord toutes les cartes à revoir, puis les nouvelles." : "Rien à revoir : place aux nouvelles cartes.") : `Tout est fait pour aujourd'hui ✓${k.next ? ` Les prochaines reviennent ${whenTxt(k.next.due)}.` : ""}`));
  top.appendChild(tl);
  if (!todo) top.appendChild(el("span", "ard-ok", "✓"));
  box.appendChild(top);
  const nums = el("div", "fc-nums");
  [[k.due.length, "à revoir"], [k.nNew, k.nNew > 1 ? "nouvelles" : "nouvelle"], [k.done, "faites aujourd'hui"]].forEach(([x, lab]) => { const d = el("div"); d.appendChild(el("b", null, String(x))); d.appendChild(el("span", null, lab)); nums.appendChild(d); });
  box.appendChild(nums);
  if (todo) { const go = el("button", "btn primary", k.due.length ? `Réviser (${todo} carte${todo > 1 ? "s" : ""})` : `Apprendre ${k.nNew} nouvelle${k.nNew > 1 ? "s" : ""} carte${k.nNew > 1 ? "s" : ""}`); go.onclick = () => startSession({ jour: true }); box.appendChild(go); }
  else if (k.freshWords && k.o.opt.nd) { const more = el("button", "btn", "Encore 5 nouvelles cartes"); more.onclick = () => { const f = fcGet(); if (f.day.d === dayKey()) { f.day.n = Math.max(0, f.day.n - 5); fcSet(f); } startSession({ jour: true }); }; box.appendChild(more); }
  v.appendChild(box);
}
function whereBox(o, onChange) {
  const max = NT[o.tome], L = Math.max(1, Math.min(max, o.lessons[o.tome] || 1));
  const g = el("div", "group"), box = el("div", "cell-box");
  const seg = el("div", "seg"); [1, 2, 3].forEach(t => { const b = el("button", t === o.tome ? "on" : null, "Tome " + t); b.onclick = () => { o.tome = t; arSet(o); onChange(); }; seg.appendChild(b); }); box.appendChild(seg);
  const row = el("div", "ar-where");
  const lab = el("div", "c-main"); lab.appendChild(el("b", null, "J'en suis à la leçon")); lab.appendChild(el("span", null, `sur ${max} dans le tome ${o.tome} — les cartes et l'IA restent à ce niveau`)); row.appendChild(lab);
  const st = el("div", "stepper"); const minus = el("button", null, "−"), out = el("output", null, String(L)), plus = el("button", null, "+");
  minus.disabled = L <= 1; plus.disabled = L >= max;
  minus.onclick = () => { o.lessons[o.tome] = L - 1; arSet(o); onChange(); }; plus.onclick = () => { o.lessons[o.tome] = L + 1; arSet(o); onChange(); };
  st.append(minus, out, plus); row.appendChild(st); box.appendChild(row);
  g.appendChild(box); return g;
}

function lessonsView(v, o) {
  v.appendChild(whereBox(o, renderArabe));
  const max = NT[o.tome], L = Math.max(1, Math.min(max, o.lessons[o.tome] || 1)), fc = fcGet();
  v.appendChild(el("div", "group-h", `Tome ${o.tome} · ${max} leçons`));
  const g = el("div", "group");
  for (let n = 1; n <= max; n++) {
    const Ld = lesson(o.tome, n);
    const a = el("a", "cell ar-lesson" + (n === L ? " cur" : n > L ? " later" : ""));
    a.href = `#arabe/${o.tome}/${n}`;
    a.appendChild(el("span", "al-n", String(n)));
    const mm = el("span", "c-main");
    mm.appendChild(el("b", null, Ld ? Ld.t : `Leçon ${n}`));
    if (Ld && Ld.k) mm.appendChild(ar("span", "al-k", Ld.k)); else if (!Ld) mm.appendChild(el("span", null, "Fiche et mots à préparer avec l'IA"));
    a.appendChild(mm);
    if (Ld) {
      const pool = poolOf(o.tome, n), seen = pool.filter(c => fc.c[c.id]).length;
      a.appendChild(el("span", "al-p" + (pool.length && seen === pool.length ? " full" : ""), `${seen}/${pool.length}`));
    }
    a.appendChild(el("span", "chev", "›"));
    g.appendChild(a);
  }
  v.appendChild(g);
  v.appendChild(el("p", "group-f", o.tome === 1 ? "Fiches écrites pour Rihal, avec nos propres exemples : elles résument la leçon, sans recopier le livre. Le nombre à droite : les mots de la leçon déjà vus en cartes." : "Pour les tomes 2 et 3, l'IA prépare la fiche et les mots de chaque leçon (une fois, puis gardés sur ta tablette). Vérifie-les avec ton livre."));
}

/* ---------- page d'une leçon ---------- */
function lessonPage(v, t, n) {
  const bk = el("a", "ar-back", "‹ Leçons"); bk.href = "#arabe"; v.appendChild(bk);
  const Ld = lesson(t, n);
  const head = el("header", "lt"); const hl = el("div");
  hl.appendChild(el("h1", null, `Leçon ${n}`)); hl.appendChild(el("p", "lt-sub", `Tome ${t}${Ld ? " · " + Ld.t : ""}`));
  head.appendChild(hl); if (Ld && Ld.k) head.appendChild(ar("span", "lt-ar", Ld.k)); v.appendChild(head);
  const o = arGet();
  if (!Ld) { iaLesson(v, t, n); return; }
  if (Ld.src === "ia") v.appendChild(el("p", "ar-ia-note", "Préparé par l'IA : vérifie avec ton livre. Une erreur ? « Refaire la fiche » tout en bas."));
  // fiche récap
  v.appendChild(el("div", "group-h", "Fiche récap"));
  const fiche = el("div", "fiche");
  (Ld.f || []).forEach(([h, p, ex]) => {
    const b = el("div", "fi-b");
    b.appendChild(elr("b", "fi-h", h));
    if (p) b.appendChild(elr("p", "fi-p", p));
    if (ex && ex.length) {
      const ul = el("div", "fi-ex");
      ex.forEach(([a, f]) => { const r = el("button", "fi-e"); r.appendChild(ar("span", "fi-ar", a)); r.appendChild(el("span", "fi-fr", f)); r.onclick = () => speakAr(a); ul.appendChild(r); });
      b.appendChild(ul);
    }
    fiche.appendChild(b);
  });
  v.appendChild(fiche);
  // mots
  const pool = poolOf(t, n), fc = fcGet();
  if (Ld.src === "ia") iaFillTitles(t, n);
  warmPhotos(pool.map(c => c.v));
  v.appendChild(el("div", "group-h", `Les mots de la leçon · ${pool.length}`));
  const go = el("button", "btn primary ar-go", "Réviser ces mots en cartes"); go.onclick = () => startSession({ pool, lesson: { t, n } }); v.appendChild(go);
  if (window.RihalEcrit) { const ex = el("button", "btn ar-go", "Exercices écrits sur cette leçon"); ex.onclick = () => window.RihalEcrit.start({ t, n }); v.appendChild(ex); }
  const grid = el("div", "mini-grid");
  pool.forEach(c => {
    const b = el("button", "mini" + (fc.c[c.id] ? " seen" : ""));
    if (hasImg(c.v)) b.appendChild(imgEl(c.v, "sm")); else b.appendChild(el("span", "mini-txt", c.v.f));
    const w = ar("span", "mini-ar", c.v.a); b.appendChild(w);
    const fr = el("span", "mini-fr", c.v.f); b.appendChild(fr);
    const gt = genreTag(c.v), gl = genreLine(c.v); if (gt) { b.classList.add("has-g"); b.appendChild(gt); } if (gl) b.appendChild(gl);
    const ch = el("span", "mini-chg", "Changer l'image"); ch.onclick = e => { e.stopPropagation(); pickImage(c.v, renderArabe); }; b.appendChild(ch);
    b.onclick = () => { b.classList.toggle("open"); speakAr(c.v.a); };
    grid.appendChild(b);
  });
  v.appendChild(grid);
  v.appendChild(el("p", "group-f", "Touche un mot pour l'entendre, voir sa traduction et changer son image." + (pool.some(c => c.v.g) ? " Dans le coin : m = masculin, f = féminin, adj = adjectif (il prend le genre du nom qu'il décrit)." : "")));
  // le prof IA, sur cette leçon
  v.appendChild(el("div", "group-h", "Avec le prof IA, sur cette leçon"));
  const ga = el("div", "group");
  [["cours", "Le cours expliqué", "La règle de la leçon, des exemples, puis une question pour vérifier."], ["exos", "Exercices", "Du même genre que ceux du livre, corrigés un par un."], ["vocab", "Vocabulaire à l'oral", "Il te pose des questions sur les mots de la leçon."], ["conv", "Conversation", "Parle en arabe avec lui, à ton niveau."]].forEach(([mode, tt, sub]) => {
    const def = AR_ACTS.find(x => x[0] === mode) || [];
    const a = el("a", "cell"); a.href = `parler-arabe.html?mode=${mode}&t=${t}&l=${n}`;
    const ic = el("span", "c-ico"); ic.style.background = def[3] || "#0a84ff"; ic.innerHTML = `<svg viewBox="0 0 24 24"><path fill="currentColor" d="${def[4] || ""}"/></svg>`; a.appendChild(ic);
    const m = el("span", "c-main"); m.appendChild(el("b", null, tt)); m.appendChild(el("span", null, sub)); a.appendChild(m);
    a.appendChild(el("span", "chev", "›")); ga.appendChild(a);
  });
  v.appendChild(ga);
  if (!o.key) v.appendChild(el("p", "group-f", "Il faut une clé Gemini gratuite : onglet Arabe › Assistant."));
  // leçon suivante / précédente
  const nav = el("div", "acts ar-nav");
  if (n > 1) { const p = el("a", "btn", "‹ Leçon " + (n - 1)); p.href = `#arabe/${t}/${n - 1}`; nav.appendChild(p); }
  if (n < NT[t]) { const x = el("a", "btn", "Leçon " + (n + 1) + " ›"); x.href = `#arabe/${t}/${n + 1}`; nav.appendChild(x); }
  v.appendChild(nav);
  if (Ld.src === "ia") { const r = el("button", "btn ghost", "Refaire la fiche avec l'IA"); r.onclick = () => { const g = iaGet(); delete g[t + ":" + n]; iaSet(g); renderArabe(); }; v.appendChild(r); }
}

/* ---------- tomes 2 et 3 : fiche et mots préparés par l'IA ---------- */
const IA_SCHEMA = { type: "OBJECT", properties: {
  titre: { type: "STRING" }, motcle: { type: "STRING" },
  fiche: { type: "ARRAY", items: { type: "OBJECT", properties: { h: { type: "STRING" }, p: { type: "STRING" }, ex: { type: "ARRAY", items: { type: "OBJECT", properties: { ar: { type: "STRING" }, fr: { type: "STRING" } }, required: ["ar", "fr"] } } }, required: ["h", "p", "ex"] } },
  mots: { type: "ARRAY", items: { type: "OBJECT", properties: { a: { type: "STRING" }, f: { type: "STRING" }, i: { type: "STRING" }, w: { type: "STRING" }, c: { type: "STRING" }, t: { type: "STRING" }, p: { type: "STRING" }, g: { type: "STRING" }, x: { type: "STRING" } }, required: ["a", "f", "i"] } }
}, required: ["titre", "fiche", "mots"] };
function iaLesson(v, t, n) {
  const box = el("div", "group"), c = el("div", "cell-box");
  c.appendChild(el("p", null, `Rihal n'a pas encore la fiche de la leçon ${n} du tome ${t}. L'IA peut la préparer : les points de grammaire en bref, avec des exemples, et les mots de la leçon (avec une image quand c'est possible).`));
  const btn = el("button", "btn primary", "Préparer la fiche avec l'IA"); c.appendChild(btn);
  const msg = el("p", "group-f"); c.appendChild(msg);
  box.appendChild(c); v.appendChild(box);
  if (!IA.has()) { btn.disabled = true; msg.textContent = "Il faut d'abord une clé Gemini gratuite : onglet Arabe › Assistant."; return; }
  btn.onclick = async () => {
    btn.disabled = true; msg.textContent = "L'IA prépare la fiche… (une vingtaine de secondes)";
    const prev = t === 3 ? "tout le tome 1, tout le tome 2" : "tout le tome 1";
    const prompt = `Tu es professeur d'arabe pour un francophone qui suit la méthode de Médine (Durûs al-lugha al-ʿarabiyya, Dr V. Abdur Rahim). Il a vu ${prev} et arrive à la leçon ${n} du tome ${t}.
Prépare, pour la leçon ${n} du tome ${t} (selon le programme habituel de cette leçon dans le livre) :
1) "titre" : le thème de la leçon en français, très court (ex. « Le verbe au présent »), et "motcle" : 1 à 3 mots arabes vocalisés qui la résument.
2) "fiche" : 3 à 6 points de grammaire ou d'usage, chacun avec "h" (titre court en français, peut contenir de l'arabe vocalisé), "p" (explication simple en 1 ou 2 phrases, tutoiement) et "ex" (1 à 3 exemples À TOI, courts, entièrement vocalisés, avec leur traduction). Ne recopie pas le livre.
3) "mots" : les 10 à 30 mots nouveaux importants de cette leçon, chacun avec "a" (arabe entièrement vocalisé, au singulier indéfini pour un nom), "f" (sens en français, court), "p" (pluriel vocalisé si c'est un nom, sinon ""), "g" ("m" pour un nom masculin, "f" pour un nom féminin, "adj" pour un adjectif, sinon "" : verbe, particule, pays, ville, pluriel), "x" (pour un adjectif : sa forme au féminin ; pour un nom de personne : le mot de l'autre genre, ex. طَبِيبٌ → طَبِيبَةٌ ; sinon ""), "i" (UN à TROIS émojis qui représentent clairement la chose, sans ambiguïté — chaîne vide si le mot est abstrait ou ne se dessine pas : verbes abstraits, particules, notions ; ne représente JAMAIS Allah, un prophète, un ange ni un être humain sacré), "w" (si c'est une chose qu'on photographie — objet, animal, aliment, lieu, partie du corps : le titre EXACT de l'article Wikipédia en anglais dont la photo principale la montre, ex. "Dromedary", "Key (lock)", "Marketplace" ; sinon "" : idée, verbe, adjectif, personne, pays, nombre, couleur), "c" (si "i" est vide : une petite phrase arabe vocalisée où le mot est remplacé par « … », sinon ""), "t" (traduction française de cette phrase complète, ou "").`;
    try {
      const r = await IA.json(prompt, IA_SCHEMA, { temp: 0.3, timeout: 90000 });
      const L = { t: String(r.titre || `Leçon ${n}`).slice(0, 80), k: r.motcle || "", f: (r.fiche || []).map(b => [b.h, b.p, (b.ex || []).map(e => [e.ar, e.fr])]), v: (r.mots || []).filter(x => x && x.a && x.f).map(x => ({ a: x.a, f: x.f, ...(x.i ? { i: x.i } : {}), ...(x.w && x.i ? { w: String(x.w).slice(0, 80) } : {}), ...(x.c && x.c.includes("…") ? { c: x.c, t: x.t || "" } : {}), ...(x.p ? { p: x.p } : {}), ...(["m", "f", "adj"].includes(x.g) ? { g: x.g, ...(x.x ? { x: x.x } : {}) } : {}) })), at: Date.now(), wDone: 1 };
      if (!L.f.length || !L.v.length) throw new Error("réponse incomplète");
      const g = iaGet(); g[t + ":" + n] = L; iaSet(g); renderArabe();
    } catch (e) { btn.disabled = false; msg.textContent = "Ça n'a pas marché : " + (e.message || e) + ". Réessaie."; }
  };
}

// leçons préparées avant les photos : l'IA donne, une fois, l'article Wikipédia de chaque mot qu'on peut photographier
const wBusy = new Set();
async function iaFillTitles(t, n) {
  const k = t + ":" + n, L0 = iaGet()[k];
  if (!L0 || L0.wDone || wBusy.has(k) || !IA.has() || !navigator.onLine) return;
  const ws = L0.v.filter(x => x.i && !x.w);
  const finish = w => { const g = iaGet(), L = g[k]; if (!L) return; if (w) L.v.forEach(x => { if (w.has(x.a)) x.w = w.get(x.a); }); L.wDone = 1; iaSet(g); };
  if (!ws.length) { finish(null); return; }
  wBusy.add(k);
  try {
    const prompt = `Pour chaque mot arabe ci-dessous (avec son sens en français), donne le titre EXACT d'un article de Wikipédia en anglais dont la photo principale montre clairement cette chose (ex. « chameau » → "Dromedary", « clé » → "Key (lock)", « marché » → "Marketplace", « ventilateur » → "Fan (machine)"). Chaîne vide si ce n'est pas une chose qu'on photographie : idée, verbe, adjectif, personne, pays, nombre, couleur, pluriel.
Réponds en JSON : {"w": ["titre ou chaîne vide", …]} — exactement ${ws.length} titres, dans l'ordre.
${ws.map((x, i) => `${i + 1}. ${x.a} = ${x.f}`).join("\n")}`;
    const r = await IA.json(prompt, { type: "OBJECT", properties: { w: { type: "ARRAY", items: { type: "STRING" } } }, required: ["w"] }, { temp: 0.1, timeout: 60000 });
    if (r && Array.isArray(r.w) && r.w.length === ws.length) finish(new Map(ws.map((x, i) => [x.a, String(r.w[i] || "").trim().slice(0, 80)])));
  } catch (_) {} finally { wBusy.delete(k); }
}

/* ---------- Cartes ---------- */
function cardsView(v, o) {
  v.appendChild(whereBox(o, renderArabe));
  const fc = fcGet(), pool = poolUpTo(o), k = counts(pool, fc);
  v.appendChild(el("p", "fc-how", "Tu vois l'image : dis le mot arabe à voix haute, puis retourne la carte. Pour les mots qu'on ne peut pas dessiner, une petite phrase à compléter. Chaque jour, la révision du jour (en haut) te redonne toutes les cartes à revoir."));
  const L = Math.max(1, Math.min(NT[o.tome], o.lessons[o.tome] || 1));
  v.appendChild(el("p", "group-f", `${k.total} mots en jeu : ${o.tome > 1 ? `les tomes 1${o.tome > 2 ? " et 2" : ""} et ` : ""}les leçons 1 à ${L} du tome ${o.tome}.${k.fresh ? ` Encore ${k.fresh} jamais vus.` : ""}${k.learned ? ` ${k.learned} bien sus (revus à plus de 3 semaines).` : ""}`));
  v.appendChild(el("div", "group-h", "Réglages des cartes"));
  const g = el("div", "group");
  const nd = el("div", "cell plain"); const nm = el("span", "c-main"); nm.appendChild(el("b", null, "Nouvelles cartes par jour")); nm.appendChild(el("span", null, "Comme dans Anki : peu mais tous les jours.")); nd.appendChild(nm);
  const st = el("div", "stepper"); const mi = el("button", null, "−"), ou = el("output", null, String(fc.opt.nd)), pl = el("button", null, "+");
  mi.onclick = () => { const f = fcGet(); f.opt.nd = Math.max(0, f.opt.nd - 5); fcSet(f); renderArabe(); }; pl.onclick = () => { const f = fcGet(); f.opt.nd = Math.min(60, f.opt.nd + 5); fcSet(f); renderArabe(); };
  st.append(mi, ou, pl); nd.appendChild(st); g.appendChild(nd);
  const sw = (lab, sub, key) => { const c = el("label", "cell plain"); const m = el("span", "c-main"); m.appendChild(el("b", null, lab)); m.appendChild(el("span", null, sub)); c.appendChild(m); const s = el("span", "switch"); const i = el("input"); i.type = "checkbox"; i.checked = !!fc.opt[key]; i.onchange = () => { const f = fcGet(); f.opt[key] = i.checked; fcSet(f); renderArabe(); }; s.appendChild(i); s.appendChild(el("i")); c.appendChild(s); g.appendChild(c); };
  sw("Aussi dans l'autre sens", "Mot arabe → image et sens : pour bien les reconnaître en lisant.", "rev");
  sw("Lire le mot à voix haute", "Avec la voix arabe de ta tablette, quand la carte se retourne.", "voice");
  v.appendChild(g);
  // les images des cartes
  v.appendChild(el("div", "group-h", "Images des cartes"));
  const gi = el("div", "group"), ci = el("div", "cell-box");
  const mode = imgMode(), si = el("div", "seg");
  [["picto", "Pictogrammes"], ["photo", "Photos"], ["emoji", "Émojis"]].forEach(([k, lab]) => { const b = el("button", k === mode ? "on" : null, lab); b.onclick = () => { const f = fcGet(); f.opt.img = k; delete f.opt.photo; fcSet(f); renderArabe(); }; si.appendChild(b); });
  ci.appendChild(si);
  ci.appendChild(el("p", "group-f", mode === "picto" ? "Des dessins faits pour montrer le sens d'un mot, même « grand », « ouvert » ou « il est allé » (ARASAAC). Un pluriel montre le dessin plusieurs fois. Les drapeaux, nombres et couleurs gardent leur émoji." : mode === "photo" ? "La photo principale de l'article Wikipédia, pour les objets, animaux et lieux. Parfois moins claire qu'un pictogramme." : "Les émojis de l'appareil seulement (rien à charger)."));
  ci.appendChild(el("p", "group-f", "Une image ne colle pas au sens ? Retourne la carte, puis « Changer l'image ». Pictogrammes : Sergio Palao, ARASAAC (arasaac.org), gouvernement d'Aragon, licence CC BY-NC-SA."));
  gi.appendChild(ci); v.appendChild(gi);
  { const seenL = new Set(); for (const c of pool) { const L = lesson(c.t, c.n); if (L && L.src === "ia" && !L.wDone && !seenL.has(c.t + ":" + c.n)) { seenL.add(c.t + ":" + c.n); iaFillTitles(c.t, c.n); break; } } }
}

/* ---------- séance de cartes ---------- */
let FC = null;
function startSession({ pool, lesson: les = null, jour = false }) {
  const o = fcGet(), now = Date.now(), end = endOfDay();
  let due, newQ;
  if (les) { // page d'une leçon : ses cartes à revoir, et toutes ses nouvelles (sans limite du jour)
    due = []; for (const c of pool) for (const id of ids(c, o)) { const st = o.c[id]; if (st && isDue(st, now, end)) due.push({ ...c, id, r: id.endsWith("|r") }); }
    due.sort((a, b) => o.c[a.id].due - o.c[b.id].due);
    newQ = freshCards(o, pool, true);
  } else { // révision du jour : toutes les cartes à revoir, puis les nouvelles du jour
    due = dueCards(o); newQ = freshCards(o, pool || poolUpTo(arGet()), false);
  }
  if (!due.length && !newQ.length) { alert(les ? "Tu as déjà vu toutes les cartes de cette leçon aujourd'hui ✓" : "Rien à revoir pour l'instant ✓"); return; }
  FC = { due, newQ, learn: [], done: 0, total: due.length + newQ.length, cur: null, flipped: false, n: 0, les, jour, revFirst: !les };
  warmPhotos([...due, ...newQ].map(c => c.v));
  fcUi(); fcNext();
}
function fcUi() {
  let d = $("fc");
  if (!d) {
    d = el("div", "fc"); d.id = "fc";
    d.innerHTML = '<div class="fc-top"><button class="icon-btn" id="fcClose" aria-label="Fermer"><svg viewBox="0 0 24 24"><path fill="currentColor" d="m6.4 5 5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4z"/></svg></button><div class="fc-bar"><i id="fcBar"></i></div><span id="fcLeft" class="fc-left"></span></div><div id="fcCard" class="fc-card"></div><div id="fcActs" class="fc-acts"></div>';
    document.body.appendChild(d);
    $("fcClose").onclick = fcClose;
    document.addEventListener("keydown", e => {
      if (!FC || $("fc").hidden) return;
      if (e.key === " " || e.key === "Enter") { e.preventDefault(); if (!FC.flipped) fcFlip(); else fcGrade(2); }
      else if (FC.flipped && "1234".includes(e.key)) fcGrade(+e.key - 1);
      else if (e.key === "Escape") fcClose();
    });
  }
  d.hidden = false; document.body.classList.add("fc-on");
}
function fcClose() { const d = $("fc"); if (d) d.hidden = true; document.body.classList.remove("fc-on"); FC = null; arBadge(); try { speechSynthesis.cancel(); } catch (_) {} if (/^#arabe/.test(location.hash) || location.hash === "") renderArabe(); }
function fcPick() {
  const now = Date.now();
  FC.learn.sort((a, b) => fcGet().c[a.id].due - fcGet().c[b.id].due);
  if (FC.learn.length && fcGet().c[FC.learn[0].id].due <= now) return FC.learn.shift();
  // révision du jour : d'abord toutes les cartes à revoir ; page d'une leçon : une nouvelle toutes les 3 révisions environ
  if (FC.newQ.length && (!FC.due.length || (!FC.revFirst && FC.n % 3 === 2))) return FC.newQ.shift();
  if (FC.due.length) return FC.due.shift();
  if (FC.newQ.length) return FC.newQ.shift();
  if (FC.learn.length) return FC.learn.shift(); // (un peu en avance : la séance continue)
  return null;
}
function fcNext() {
  const c = fcPick();
  const left = FC.due.length + FC.newQ.length + FC.learn.length + (c ? 1 : 0);
  $("fcBar").style.width = Math.min(100, Math.round(100 * FC.done / Math.max(1, FC.done + left))) + "%";
  $("fcLeft").textContent = left ? String(left) : "";
  const card = $("fcCard"), acts = $("fcActs"); card.textContent = ""; acts.textContent = "";
  if (!c) { fcEnd(); return; }
  FC.cur = c; FC.flipped = false; FC.n++;
  const v = c.v, st = fcGet().c[c.id];
  if (!st) card.appendChild(el("span", "fc-tag", "Nouvelle"));
  const front = el("div", "fc-front");
  if (c.r) { // arabe → image
    front.appendChild(ar("div", "fc-word", v.a));
    front.appendChild(el("div", "fc-hint", "Que veut dire ce mot ?"));
    if (fcGet().opt.voice) setTimeout(() => speakAr(v.a), 150);
  } else if (hasImg(v)) {
    front.appendChild(imgEl(v));
    if (v.c) front.appendChild(ar("div", "fc-ctx", v.c));
    front.appendChild(el("div", "fc-hint", "Dis le mot en arabe"));
  } else {
    if (v.c) { front.appendChild(ar("div", "fc-ctx big", v.c)); if (v.t) front.appendChild(el("div", "fc-tr", v.t)); front.appendChild(el("div", "fc-hint", "Quel mot manque ?")); }
    else { front.appendChild(el("div", "fc-fr", v.f)); front.appendChild(el("div", "fc-hint", "Dis-le en arabe")); }
  }
  card.appendChild(front);
  card.onclick = () => { if (!FC.flipped) fcFlip(); };
  const b = el("button", "btn primary fc-show", "Voir la réponse"); b.onclick = fcFlip; acts.appendChild(b);
}
function fcFlip() {
  if (!FC || FC.flipped) return;
  FC.flipped = true;
  fcBack(true);
}
function fcBack(first) {
  const c = FC.cur, v = c.v, card = $("fcCard"), st = fcGet().c[c.id];
  card.textContent = ""; card.onclick = null;
  const back = el("div", "fc-back");
  if (hasImg(v)) {
    const im = imgEl(v, "sm md"); back.appendChild(im);
    const row = el("div", "fc-imgrow");
    const chg = el("button", "fc-chg", "Changer l'image"); chg.onclick = e => { e.stopPropagation(); pickImage(v, () => { if (FC && FC.cur === c) fcBack(false); }); }; row.appendChild(chg);
    const cred = el("a", "fc-credit"); cred.target = "_blank"; cred.rel = "noopener"; row.appendChild(cred);
    const upd = () => { const c = im.classList.contains("ph") && creditOf({ src: im.dataset.src, f: im.dataset.f }); cred.hidden = !c; if (c) { cred.textContent = c[0]; cred.href = c[1]; } };
    upd(); new MutationObserver(upd).observe(im, { attributes: true, childList: true });
    back.appendChild(row);
  } else { const chg = el("button", "fc-chg", "Ajouter une image"); chg.onclick = e => { e.stopPropagation(); pickImage(v, () => { if (FC && FC.cur === c) fcBack(false); }); }; back.appendChild(chg); }
  const w = ar("button", "fc-word", v.a); w.onclick = () => speakAr(v.a); back.appendChild(w);
  if (v.p) back.appendChild(ar("div", "fc-pl", "ج " + v.p));
  back.appendChild(el("div", "fc-fr", v.f));
  const gl = genreLine(v); if (gl) back.appendChild(gl);
  if (v.c) { back.appendChild(ar("div", "fc-ctx", filled(v))); if (v.t) back.appendChild(el("div", "fc-tr", v.t)); }
  const src = el("div", "fc-src", `Tome ${c.t} · leçon ${c.n}`); back.appendChild(src);
  card.appendChild(back);
  if (!first) return;
  if (fcGet().opt.voice && !c.r) speakAr(v.a);
  const acts = $("fcActs"); acts.textContent = "";
  [["À revoir", 0, "g0"], ["Difficile", 1, "g1"], ["Correct", 2, "g2"], ["Facile", 3, "g3"]].forEach(([lab, g, cls]) => {
    const b = el("button", "fc-g " + cls); b.appendChild(el("b", null, lab)); b.appendChild(el("span", null, ivText(st, g))); b.onclick = () => fcGrade(g); acts.appendChild(b);
  });
}
function fcGrade(g) {
  if (!FC || !FC.flipped) return;
  const c = FC.cur, o = fcGet(), was = o.c[c.id];
  o.c[c.id] = grade(was, g);
  if (o.day.d !== dayKey()) o.day = { d: dayKey(), n: 0, rv: 0 };
  if (!was && !c.r) o.day.n++;
  if (o.c[c.id].s !== "learn") o.day.rv = (o.day.rv || 0) + 1; // (carte finie pour aujourd'hui)
  fcSet(o); arBadge();
  if (o.c[c.id].s === "learn") FC.learn.push(c); else FC.done++;
  fcNext();
}
function fcEnd() {
  const card = $("fcCard"), acts = $("fcActs");
  const o = fcGet(), next = Object.values(o.c).filter(s => s.due > Date.now()).sort((a, b) => a.due - b.due)[0];
  const end = el("div", "fc-end");
  end.appendChild(el("div", "fc-end-ico", "✓"));
  end.appendChild(el("b", null, FC.les ? `Leçon ${FC.les.n} : c'est fait !` : "Révision du jour finie !"));
  end.appendChild(el("p", null, `${FC.done} carte${FC.done > 1 ? "s" : ""} revue${FC.done > 1 ? "s" : ""}.${next ? " Les prochaines reviennent " + whenTxt(next.due) + "." : ""}`));
  card.appendChild(end);
  const b = el("button", "btn primary fc-show", "Terminer"); b.onclick = fcClose; acts.appendChild(b);
}

/* ---------- Assistant ---------- */
function iaView(v, o) {
  v.appendChild(whereBox(o, renderArabe));
  v.appendChild(el("div", "group-h", "S'entraîner avec le prof IA"));
  const ga = el("div", "group");
  AR_ACTS.forEach(([mode, t, sub, col, path]) => {
    const a = el("a", "cell"); a.href = `parler-arabe.html?mode=${mode}`;
    const ic = el("span", "c-ico"); ic.style.background = col; ic.innerHTML = `<svg viewBox="0 0 24 24"><path fill="currentColor" d="${path}"/></svg>`; a.appendChild(ic);
    const m = el("span", "c-main"); m.appendChild(el("b", null, t)); m.appendChild(el("span", null, sub)); a.appendChild(m);
    a.appendChild(el("span", "chev", "›")); ga.appendChild(a);
  });
  v.appendChild(ga);
  v.appendChild(el("p", "group-f", "Pour travailler une leçon précise, ouvre-la dans « Leçons » : le prof IA reçoit sa fiche et ses mots."));
  v.appendChild(el("div", "group-h", "Clé Gemini (gratuite)"));
  const g = el("div", "group"), c = el("div", "cell-box ia-key");
  c.appendChild(el("p", null, o.key ? "Clé enregistrée ✓ — elle reste sur ta tablette. Elle sert aussi au mot à mot du Coran en français et aux fiches des tomes 2 et 3." : "Avec un compte Google, crée une clé sur aistudio.google.com (bouton « Get API key », gratuit, 1 minute), puis colle-la ici."));
  const row = el("div", "ia-row"); const inp = el("input"); inp.type = "password"; inp.placeholder = o.key ? "••••••••  (nouvelle clé)" : "Colle ta clé ici"; inp.autocomplete = "off";
  const sv = el("button", "btn primary", "Enregistrer");
  sv.onclick = () => { const k = inp.value.trim(); if (!k) return; const x = arGet(); x.key = k; arSet(x); renderArabe(); };
  row.append(inp, sv); c.appendChild(row);
  if (o.key) { const rm = el("button", "btn ghost", "Effacer la clé"); rm.onclick = () => { if (!confirm("Effacer la clé Gemini de cette tablette ?")) return; const x = arGet(); x.key = ""; arSet(x); renderArabe(); }; c.appendChild(rm); }
  g.appendChild(c); v.appendChild(g);
}

window.RihalArabe = { lesson, poolUpTo, grade, counts, emojiOk, speakAr, startSession, imgEl, hasImg, whereBox, NT };
// la pastille de l'onglet : à l'ouverture, au retour dans l'appli, et de temps en temps (les cartes en cours d'apprentissage reviennent en quelques minutes)
arBadge();
document.addEventListener("visibilitychange", () => { if (!document.hidden) { arBadge(); if (/^#arabe$/.test(location.hash) && !FC) renderArabe(); } });
setInterval(arBadge, 5 * MIN);
// (l'onglet a pu être demandé avant que ce fichier soit chargé)
if (/^#arabe/.test(location.hash) && $("arabe") && !$("arabe").hidden) renderArabe();
})();
