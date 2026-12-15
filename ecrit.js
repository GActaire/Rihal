/* Rihal — Arabe › Écrit : exercices écrits sans IA, corrigés à la fin (méthode de Médine).
   Tout vient des leçons (les mots, les phrases à trou, les pluriels, les exemples des fiches) ou de règles sûres de la
   langue (l'article الْ et la chadda des lettres solaires, le féminin en ـَةٌ, les possessifs ـِي ـُكَ ـُهُ…).
   Correction lettre par lettre ; les voyelles sont vérifiées quand tu les écris (sans voyelles, seules les lettres
   comptent). Rihal retient ce que tu rates pour te le redonner plus souvent. */
(() => {
const { $, el, arGet } = window.RihalUI;
const RA = window.RihalArabe;
if (!RA) return;
const EC_LS = "rihal_ecrit_v1", DAY = 864e5;
const ar = (tag, cls, txt) => { const e = el(tag, cls, txt); e.dir = "rtl"; e.lang = "ar"; return e; };
const TYPES = [
  ["mot", "Écrire le mot", "Le sens en français (et l'image) → le mot arabe"],
  ["trou", "Phrase à trou", "Le mot qui manque dans une phrase de la leçon"],
  ["plur", "Pluriel", "Le pluriel d'un nom, comme dans le livre"],
  ["art", "Article الْ", "Mettre « le, la » : بَيْتٌ devient الْبَيْتُ, avec la chadda des lettres solaires", 3],
  ["fem", "Accord au féminin", "L'adjectif accordé au nom (ـَةٌ ou pas)", 6],
  ["pos", "Possessifs", "كِتَابِي ، كِتَابُكَ ، كِتَابُهُ…", 10],
  ["trad", "Traduction", "Une phrase des fiches, du français vers l'arabe"],
  ["dict", "Dictée", "Rihal lit, tu écris (voix arabe de l'appareil)"],
];
const TYPE = Object.fromEntries(TYPES.map(x => [x[0], x]));
const ecGet = () => {
  let o = {}; try { o = JSON.parse(localStorage.getItem(EC_LS)) || {}; } catch (_) {}
  o.s = o.s || {}; o.h = o.h || [];
  o.opt = { n: 10, scope: "upto", kb: "rihal", ...(o.opt || {}) };
  o.opt.types = { mot: true, trou: true, plur: true, art: true, fem: true, pos: true, trad: true, dict: true, ...(o.opt.types || {}) };
  return o;
};
const ecSet = o => { try { localStorage.setItem(EC_LS, JSON.stringify(o)); } catch (_) {} };
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

/* ---------- l'écriture arabe : nettoyer, découper, comparer ---------- */
const MARK_RE = /[ً-ْٰ]/, MARKS_G = /[ً-ْٰ]/g;
const T_DAMM = "ٌ", FATHA = "َ", DAMMA = "ُ", KASRA = "ِ", SHADDA = "ّ", SUKUN = "ْ";
function clean(s) {
  return (s || "").replace(/[ﷰ-﷿]/g, " ").normalize("NFKC")
    .replace(/ٱ/g, "ا").replace(/ـ/g, "").replace(/[ۖ-ۭ]/g, "")
    .replace(/[«»"“”'‘’()\[\]،؛؟.,;:!?…–—-]/g, " ").replace(/\s+/g, " ").trim();
}
// une lettre et ses signes (voyelles, chadda…), dans un ordre fixe
function clusters(w) {
  const out = [];
  for (const ch of w) { if (MARK_RE.test(ch)) { if (out.length) out[out.length - 1].m += ch; } else out.push({ b: ch, m: "" }); }
  out.forEach(c => { c.m = [...c.m].sort().join(""); });
  return out;
}
const joinCl = cl => cl.map(c => c.b + c.m).join("").normalize("NFC");
const skel = s => s.replace(MARKS_G, "");
// petites différences d'orthographe (pas une autre lettre) : la hamza et son support, ة / ه, ى / ي
const NEAR = ["اأإآءؤئ", "ةه", "ىي"];
const near = (a, b) => NEAR.some(g => g.includes(a) && g.includes(b));
const CONF = [["س", "ص"], ["ت", "ط"], ["د", "ض"], ["ذ", "ز", "ظ"], ["ك", "ق"], ["ه", "ح"], ["ء", "ع"], ["ث", "س"], ["ة", "ت"], ["ا", "ى"], ["و", "ؤ"]];
function letterNote(x, y) {
  if ("اأإآءؤئ".includes(x) && "اأإآءؤئ".includes(y)) return `la hamza : ${y} (pas ${x})`;
  if (near(x, y)) return `${y} et pas ${x}`;
  if (CONF.some(g => g.includes(x) && g.includes(y))) return `${y} et pas ${x} (ils se ressemblent à l'oreille)`;
  return "";
}
function lev(a, b) {
  let d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) { const nd = [i]; for (let j = 1; j <= b.length; j++) nd[j] = Math.min(d[j] + 1, nd[j - 1] + 1, d[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); d = nd; }
  return d[b.length];
}
// alignement (comme un correcteur : lettres ou mots en trop, oubliés, changés)
function align(U, A, cost) {
  const n = U.length, m = A.length, D = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  for (let i = 0; i <= n; i++) D[i][0] = i;
  for (let j = 0; j <= m; j++) D[0][j] = j;
  for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) D[i][j] = Math.min(D[i - 1][j] + 1, D[i][j - 1] + 1, D[i - 1][j - 1] + cost(U[i - 1], A[j - 1]));
  const P = []; let i = n, j = m;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && Math.abs(D[i][j] - D[i - 1][j - 1] - cost(U[i - 1], A[j - 1])) < 1e-9) { P.push([i - 1, j - 1]); i--; j--; }
    else if (i > 0 && Math.abs(D[i][j] - D[i - 1][j] - 1) < 1e-9) { P.push([i - 1, -1]); i--; }
    else { P.push([-1, j - 1]); j--; }
  }
  return P.reverse();
}
// un mot : lettres (sûr), puis voyelles là où tu en as écrit ; req.shadda : la chadda de la lettre solaire (après الـ) est
// exigée ; req.noEnd : la terminaison n'est pas notée
function cmpWord(u, a, req = {}) {
  const U = clusters(u), A = clusters(a), notes = new Set();
  const P = align(U, A, (x, y) => x.b === y.b ? 0 : near(x.b, y.b) ? 0.4 : 1);
  const uf = U.map(() => ""), af = A.map(() => "");
  let bad = 0, nr = 0, vow = 0;
  for (const [i, j] of P) {
    if (i < 0) { af[j] = "miss"; bad++; continue; }
    if (j < 0) { uf[i] = "bad"; bad++; continue; }
    const x = U[i], y = A[j];
    if (x.b !== y.b) {
      const nt = letterNote(x.b, y.b); if (nt) notes.add(nt);
      if (near(x.b, y.b)) { nr++; uf[i] = af[j] = "near"; } else { bad++; uf[i] = "bad"; af[j] = "miss"; }
      continue;
    }
    if (req.shadda && j === 2 && A[0].b === "ا" && A[1].b === "ل" && y.m.includes(SHADDA) && !x.m.includes(SHADDA)) { vow++; uf[i] = af[j] = "vow"; notes.add("il manque la chadda (lettre solaire)"); continue; }
    if (req.noEnd && j === A.length - 1) continue;
    if ([...x.m].some(c => !y.m.includes(c))) {
      vow++; uf[i] = af[j] = "vow";
      const solar = y.b === "ل" && j === 1 && A[0].b === "ا" && A[2] && A[2].m.includes(SHADDA) && x.m.includes(SUKUN);
      notes.add(solar ? "pas de soukoun sur le ل devant une lettre solaire" : "voyelles");
    }
  }
  return { st: bad ? "faux" : nr || vow ? "presque" : "ok", bad, nr, vow, U, A, uf, af, notes };
}
// une réponse (un mot ou une phrase) : mot par mot
function cmpOne(u, a, req) {
  const UT = clean(u).split(" ").filter(Boolean), AT = clean(a).split(" ").filter(Boolean), notes = new Set();
  const P = align(UT, AT, (x, y) => { const p = skel(x), q = skel(y); if (p === q) return 0; return lev(p, q) <= Math.max(1, Math.floor(q.length / 3)) ? 0.6 : 1.4; });
  const parts = []; let errs = 0, clean_ = true;
  for (const [i, j] of P) {
    if (i < 0) { errs++; clean_ = false; parts.push({ j, miss: true }); continue; }
    if (j < 0) { errs++; clean_ = false; parts.push({ i, extra: true }); continue; }
    const r = cmpWord(UT[i], AT[j], req); parts.push({ i, j, r });
    if (r.st !== "faux" || r.bad <= 1) r.notes.forEach(n => notes.add(n)); // (pas les remarques d'un mot qui n'a rien à voir)
    if (r.st === "faux") { errs++; clean_ = false; } else if (r.st === "presque") clean_ = false;
  }
  if (!UT.length) return { st: "faux", UT, AT, parts: AT.map((_, j) => ({ j, miss: true })), notes, errs: AT.length };
  // les bonnes lettres, mais des mots collés ou coupés autrement
  if (UT.length !== AT.length && skel(UT.join("")) === skel(AT.join(""))) { notes.add("les mots sont collés ou séparés autrement"); return { st: "presque", UT, AT, parts, notes, errs: 1 }; }
  const st = !errs ? (clean_ ? "ok" : "presque") : errs === 1 && AT.length >= 4 ? "presque" : "faux";
  return { st, UT, AT, parts, notes, errs };
}
const RANK = { ok: 0, presque: 1, faux: 2 };
function judge(u, answers, req) {
  let best = null;
  for (const a of answers) { const r = cmpOne(u, a, req); r.ans = a; if (!best || RANK[r.st] < RANK[best.st] || (r.st === best.st && r.errs < best.errs)) best = r; }
  return best;
}
// affichage : ta réponse (erreurs en couleur) ; la bonne réponse (ce qui manquait en couleur)
function showParts(res, side) {
  const box = ar("div", "ex-ans " + side);
  const list = res.parts.filter(p => side === "you" ? p.i != null : p.j != null).sort((p, q) => side === "you" ? p.i - q.i : p.j - q.j);
  list.forEach((p, k) => {
    if (k) box.appendChild(document.createTextNode(" "));
    if (p.extra || p.miss) { box.appendChild(el("span", side === "you" ? "x-extra" : "x-miss", side === "you" ? res.UT[p.i] : res.AT[p.j])); return; }
    const cl = side === "you" ? p.r.U : p.r.A, fl = side === "you" ? p.r.uf : p.r.af;
    const w = el("span", "x-w");
    cl.forEach((c, n) => { const s = el("span", fl[n] ? "x-" + fl[n] : null, c.b + c.m); w.appendChild(s); });
    box.appendChild(w);
  });
  if (!list.length) box.appendChild(el("span", "x-empty", "—"));
  return box;
}

/* ---------- règles sûres de la langue ---------- */
const SUN = "تثدذرزسشصضطظلن";
// mot au cas sujet indéfini (…ٌ) → ses lettres et signes ; null sinon
function stemOf(w) {
  if (!w || w.includes(" ")) return null;
  const cl = clusters(w.normalize("NFC"));
  return cl.length > 1 && cl[cl.length - 1].m.includes(T_DAMM) ? cl : null;
}
const endWith = (cl, mark) => { const out = cl.map(c => ({ ...c })), l = out[out.length - 1]; l.m = [...l.m.replace(T_DAMM, mark)].sort().join(""); return out; };
// بَيْتٌ → الْبَيْتُ ; شَمْسٌ → الشَّمْسُ
function defOf(w) {
  const cl = stemOf(w); if (!cl || "اٱ".includes(cl[0].b)) return null;
  const out = endWith(cl, DAMMA);
  if (SUN.includes(out[0].b)) { out[0].m = [...(SHADDA + out[0].m)].sort().join(""); return "ال" + joinCl(out); }
  return "ال" + SUKUN + joinCl(out);
}
// كَبِيرٌ → كَبِيرَةٌ
function femOf(w) { const cl = stemOf(w); return cl ? joinCl(endWith(cl, FATHA)) + "ة" + T_DAMM : null; }
// كِتَابٌ → كِتَابِي / كِتَابُكَ… ; سَيَّارَةٌ → سَيَّارَتِي
const POS = [
  ["ي", "à moi (mon, ma)", 10], ["كَ", "à toi, un homme (ton, ta)", 10], ["هُ", "à lui (son, sa)", 10], ["هَا", "à elle (son, sa)", 10],
  ["كِ", "à toi, une femme (ton, ta)", 12], ["هُمْ", "à eux (leur)", 13], ["نَا", "à nous (notre)", 14], ["كُمْ", "à vous (votre)", 14],
];
function posOf(w, suf) {
  const cl = stemOf(w); if (!cl) return null;
  const out = endWith(cl, suf === "ي" ? KASRA : DAMMA), l = out[out.length - 1];
  if (l.b === "ة") l.b = "ت";
  return joinCl(out) + suf.normalize("NFC");
}
// tome 1 : noms et adjectifs pour l'accord (seulement des phrases qui ont du sens)
const ACC = {
  adjObj: ["كَبِيرٌ", "صَغِيرٌ", "جَدِيدٌ", "قَدِيمٌ", "جَمِيلٌ", "نَظِيفٌ", "وَسِخٌ"], adjOpen: ["مَفْتُوحٌ", "مُغْلَقٌ"], adjBreak: ["مَكْسُورٌ"],
  adjHum: ["طَوِيلٌ", "قَصِيرٌ", "مَرِيضٌ", "جَالِسٌ", "وَاقِفٌ", "مُجْتَهِدٌ", "غَنِيٌّ", "فَقِيرٌ", "قَوِيٌّ"],
  objM: ["بَيْتٌ", "بَابٌ", "كِتَابٌ", "قَلَمٌ", "مِفْتَاحٌ", "مَكْتَبٌ", "سَرِيرٌ", "كُرْسِيٌّ", "قَمِيصٌ", "مَسْجِدٌ"],
  objF: ["سَيَّارَةٌ", "حَقِيبَةٌ", "غُرْفَةٌ", "مَدْرَسَةٌ", "جَامِعَةٌ", "سَاعَةٌ", "نَافِذَةٌ", "مِلْعَقَةٌ", "دَرَّاجَةٌ", "مَكْتَبَةٌ", "مَدِينَةٌ"],
  open: ["بَابٌ", "نَافِذَةٌ", "حَقِيبَةٌ", "مَسْجِدٌ", "مَدْرَسَةٌ", "مَكْتَبَةٌ"],
  brk: ["قَلَمٌ", "كُرْسِيٌّ", "مِفْتَاحٌ", "سَرِيرٌ", "سَاعَةٌ", "مِلْعَقَةٌ", "نَافِذَةٌ", "بَابٌ", "دَرَّاجَةٌ"],
  humM: ["طَالِبٌ", "رَجُلٌ", "وَلَدٌ", "طَبِيبٌ", "مُدَرِّسٌ", "تَاجِرٌ", "مُدِيرٌ"], humF: ["بِنْتٌ", "طَبِيبَةٌ", "مُدَرِّسَةٌ", "مُمَرِّضَةٌ", "مُدِيرَةٌ", "فَتَاةٌ"],
};
const NOT_POS = new Set(["أَبٌ", "أَخٌ", "كَبِيرٌ", "صَغِيرٌ"]); // (أَبُوكَ, أَخُوهُ : à part ; des adjectifs)
// un nom (pour les possessifs) : pas un adjectif (phrase « الـ… … » de la leçon), pas un nombre
const isNoun = v => !NOT_POS.has(v.a) && !(v.c && /^ال\S+ …[\s.]*$/.test(v.c.trim())) && !/[\u20E3🔟]/u.test(v.i || "");

/* ---------- les exercices possibles ---------- */
const lvlOf = o => ({ t: o.tome, n: Math.max(1, Math.min(RA.NT[o.tome], (o.lessons || {})[o.tome] || 1)) });
function lessonsUpTo(lv) { const out = []; for (let t = 1; t <= lv.t; t++) { const max = t < lv.t ? RA.NT[t] : lv.n; for (let n = 1; n <= max; n++) out.push({ t, n }); } return out; }
const translit = f => /^[a-zà-ÿ]/.test(f) && /[âîûʿḥ]/.test(f);
const frKey = f => (f || "").toLowerCase().replace(/\(.*?\)/g, "").split(/[,;]/)[0].trim();
function buildItems(lessons, lv) {
  const items = [], V = [], EXS = [];
  for (const { t, n } of lessons) {
    const L = RA.lesson(t, n); if (!L) continue;
    (L.v || []).forEach(v => V.push({ t, n, v }));
    (L.f || []).forEach(b => (b[2] || []).forEach(([a, f]) => { if (a && f && !translit(f)) EXS.push({ t, n, a, f }); }));
  }
  const gate = min => lv.t > 1 || lv.n >= min;
  const byA = new Map(); V.forEach(x => { if (!byA.has(x.v.a)) byA.set(x.v.a, x); });
  // mots qui ont le même sens en français (et le même article) : chacun est accepté
  const byF = new Map(); V.forEach(x => { const k = frKey(x.v.f) + (x.v.a.startsWith("ال") ? "|al" : ""); if (!byF.has(k)) byF.set(k, new Set()); byF.get(k).add(x.v.a); });
  for (const x of V) {
    const { v } = x;
    items.push({ ...x, type: "mot", key: "mot|" + v.a, ans: [...byF.get(frKey(v.f) + (v.a.startsWith("ال") ? "|al" : ""))] });
    if (v.c && v.c.includes("…")) items.push({ ...x, type: "trou", key: "trou|" + v.a, ans: [v.a], req: { noEnd: true } });
    if (v.p && !v.a.includes(" ")) items.push({ ...x, type: "plur", key: "plur|" + v.a, ans: [v.p] });
    if (gate(3)) { const d = defOf(v.a); if (d) items.push({ ...x, type: "art", key: "art|" + v.a, ans: [d], req: { shadda: true } }); }
    if (gate(10) && v.i && isNoun(v) && !ACC.adjObj.concat(ACC.adjHum, ACC.adjOpen, ACC.adjBreak).includes(v.a) && stemOf(v.a))
      POS.filter(p => gate(p[2])).forEach(([suf, lab]) => { const a = posOf(v.a, suf); if (a) items.push({ ...x, type: "pos", key: `pos|${v.a}|${suf}`, ans: [a], suf, lab }); });
  }
  if (gate(6)) { // accord : nom défini + adjectif (féminin si le nom l'est)
    const pairs = [];
    const add = (nouns, adjs) => nouns.forEach(nn => adjs.forEach(aa => { if (byA.has(nn) && byA.has(aa)) pairs.push([nn, aa]); }));
    add(ACC.objM.concat(ACC.objF), ACC.adjObj); add(ACC.open, ACC.adjOpen); add(ACC.brk, ACC.adjBreak); add(ACC.humM.concat(ACC.humF), ACC.adjHum);
    for (const [nn, aa] of pairs) {
      const fem = ACC.objF.includes(nn) || ACC.humF.includes(nn), def = defOf(nn), ans = fem ? femOf(aa) : aa;
      if (def && ans) { const xn = byA.get(nn); items.push({ t: xn.t, n: xn.n, v: xn.v, adj: byA.get(aa).v, type: "fem", key: `fem|${nn}|${aa}`, ans: [ans], def, fem }); }
    }
  }
  for (const e of EXS) items.push({ t: e.t, n: e.n, ex: e, type: "trad", key: "trad|" + e.a, ans: [e.a] });
  if (voiceOk()) {
    V.filter(x => !x.v.a.includes(" ") || x.v.a.split(" ").length <= 3).forEach(x => items.push({ ...x, type: "dict", key: "dict|" + x.v.a, ans: [x.v.a], say: x.v.a }));
    EXS.filter(e => clean(e.a).split(" ").length <= 4).forEach(e => items.push({ t: e.t, n: e.n, ex: e, type: "dict", key: "dict|" + e.a, ans: [e.a], say: e.a }));
  }
  return items;
}
function weight(x, st, lv) {
  const s = st[x.key]; let w = 1;
  if (x.t === lv.t && x.n === lv.n) w += 1.5; // la leçon où tu en es
  if (!s) w += 0.8; else { w += 1.6 * s.ko - 0.5 * s.ok; if (Date.now() - s.at < DAY) w *= 0.4; }
  return Math.max(0.1, w);
}
function choose(items, n, st, lv) {
  const by = {}; items.forEach(x => { (by[x.type] = by[x.type] || []).push(x); });
  const types = shuffle(Object.keys(by)), out = [], usedK = new Set(), usedA = new Set();
  let k = 0;
  while (out.length < n && types.length) {
    const ty = types[k % types.length];
    const pool = by[ty].filter(x => !usedK.has(x.key) && !usedA.has(x.ans[0]) && !(x.v && usedA.has("v|" + x.v.a) && x.type !== "fem"));
    if (!pool.length) { types.splice(k % types.length, 1); continue; }
    const w = pool.map(x => weight(x, st, lv)); let r = Math.random() * w.reduce((s, z) => s + z, 0), p = 0;
    while (p < pool.length - 1 && (r -= w[p]) > 0) p++;
    const it = pool[p]; out.push(it); usedK.add(it.key); usedA.add(it.ans[0]); if (it.v && it.type !== "fem") usedA.add("v|" + it.v.a);
    k++;
  }
  return out;
}

/* ---------- dictée : la voix arabe de l'appareil ---------- */
let VOICE = null;
function voiceOk() {
  try { if (!window.speechSynthesis) return false; if (VOICE === null) { const vs = speechSynthesis.getVoices(); if (vs.length) VOICE = vs.some(v => /^ar/i.test(v.lang)); else return false; } return VOICE; } catch (_) { return false; }
}
try { if (window.speechSynthesis) speechSynthesis.addEventListener("voiceschanged", () => { VOICE = null; }); } catch (_) {}

/* ---------- le clavier arabe de Rihal (avec les voyelles) ---------- */
const KB = [["ض", "ص", "ث", "ق", "ف", "غ", "ع", "ه", "خ", "ح", "ج", "د"], ["ش", "س", "ي", "ب", "ل", "ا", "ت", "ن", "م", "ك", "ط"], ["ئ", "ء", "ؤ", "ر", "لا", "ى", "ة", "و", "ز", "ظ", "ذ"], ["أ", "إ", "آ", " ", "⌫"]];
const KBM = [[FATHA, "fatha (a)"], [DAMMA, "damma (ou)"], [KASRA, "kasra (i)"], [SUKUN, "soukoun"], [SHADDA, "chadda"], ["ً", "tanwîn an"], [T_DAMM, "tanwîn oun"], ["ٍ", "tanwîn in"]];
function typeInto(inp, s) {
  const a = inp.selectionStart ?? inp.value.length, b = inp.selectionEnd ?? a;
  if (s == null) { if (a !== b) inp.setRangeText("", a, b, "end"); else if (a > 0) inp.setRangeText("", a - 1, a, "end"); }
  else inp.setRangeText(s, a, b, "end");
  inp.dispatchEvent(new Event("input"));
}
function keyboard(inp) {
  const kb = el("div", "ex-kb");
  const key = (lab, ins, cls, title) => {
    const b = el("button", "kb-k" + (cls ? " " + cls : ""), lab); b.type = "button"; if (title) { b.title = title; b.setAttribute("aria-label", title); }
    b.onpointerdown = e => e.preventDefault(); b.onmousedown = e => e.preventDefault(); // (le texte garde le curseur)
    b.onclick = e => { e.preventDefault(); typeInto(inp, ins); };
    return b;
  };
  const row = (keys, cls) => { const r = el("div", "kb-row" + (cls ? " " + cls : "")); keys.forEach(k => r.appendChild(k)); kb.appendChild(r); };
  row(KBM.map(([m, t]) => key("◌" + m, m, "mk", t)), "marks");
  KB.forEach(r => row(r.map(ch => ch === " " ? key("espace", " ", "sp", "Espace") : ch === "⌫" ? key("⌫", null, "bk", "Effacer") : key(ch, ch))));
  return kb;
}

/* ---------- la séance ---------- */
let EX = null;
function start({ lessons, lv, label }) {
  const o = ecGet(); lv = lv || lessons[lessons.length - 1];
  const all = buildItems(lessons, lv).filter(x => o.opt.types[x.type]);
  const list = choose(all, o.opt.n, o.s, lv);
  if (!list.length) { alert("Pas encore d'exercice possible ici avec les types choisis."); return; }
  runList(list, label);
}
function runList(list, label) {
  EX = { list, i: 0, ans: [], label };
  let d = $("ex");
  if (!d) {
    d = el("div", "fc ex"); d.id = "ex";
    d.innerHTML = '<div class="fc-top"><button class="icon-btn" id="exClose" aria-label="Fermer"><svg viewBox="0 0 24 24"><path fill="currentColor" d="m6.4 5 5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4z"/></svg></button><div class="fc-bar"><i id="exBar"></i></div><span id="exLeft" class="fc-left"></span></div><div id="exBody" class="ex-body"></div>';
    document.body.appendChild(d);
    $("exClose").onclick = () => { if (EX && EX.i > 0 && !EX.done && !confirm("Arrêter ? Les réponses de cette série ne seront pas corrigées.")) return; close(); };
  }
  d.hidden = false; document.body.classList.add("fc-on");
  show();
}
function close() { const d = $("ex"); if (d) d.hidden = true; document.body.classList.remove("fc-on"); EX = null; try { speechSynthesis.cancel(); } catch (_) {} if (/^#arabe/.test(location.hash) && window.renderArabe) window.renderArabe(); }
function blankIn(c) { // la phrase à trou, avec un trou bien visible
  const box = ar("div", "ex-ctx"), [a, b] = c.split("…");
  box.appendChild(document.createTextNode(a)); box.appendChild(el("span", "ex-gap", "   ")); box.appendChild(document.createTextNode(b || ""));
  return box;
}
function prompt(it, box) {
  const lab = el("div", "ex-type", TYPE[it.type][1]); box.appendChild(lab);
  const v = it.v;
  if (it.type === "mot") {
    if (RA.hasImg(v)) box.appendChild(RA.imgEl(v, ""));
    box.appendChild(el("div", "ex-fr", v.f)); box.appendChild(el("div", "ex-hint", "Écris-le en arabe"));
  } else if (it.type === "trou") {
    box.appendChild(blankIn(v.c)); box.appendChild(el("div", "ex-hint", v.t || `(${v.f})`));
  } else if (it.type === "plur") {
    box.appendChild(ar("div", "ex-word", v.a)); box.appendChild(el("div", "ex-hint", `${v.f} — écris le pluriel`));
  } else if (it.type === "art") {
    box.appendChild(ar("div", "ex-word", v.a)); box.appendChild(el("div", "ex-hint", `${v.f} — écris-le avec l'article الْ (« le, la »)`));
  } else if (it.type === "fem") {
    box.appendChild(blankIn(it.def + " … ")); box.appendChild(ar("div", "ex-word sm", it.adj.a)); box.appendChild(el("div", "ex-hint", `${frKey(v.f)} · ${frKey(it.adj.f)} — accorde l'adjectif`));
  } else if (it.type === "pos") {
    box.appendChild(ar("div", "ex-word", v.a)); box.appendChild(el("div", "ex-pill", it.lab)); box.appendChild(el("div", "ex-hint", `${v.f} — ajoute le possessif`));
  } else if (it.type === "trad") {
    box.appendChild(el("div", "ex-fr", it.ex.f)); box.appendChild(el("div", "ex-hint", "Écris-la en arabe"));
  } else if (it.type === "dict") {
    const b = el("button", "ex-say", "🔊"); b.title = "Réécouter"; b.onclick = () => RA.speakAr(it.say); box.appendChild(b);
    box.appendChild(el("div", "ex-hint", "Écoute et écris ce que tu entends (touche pour réécouter)"));
    setTimeout(() => { if (EX && EX.list[EX.i] === it) RA.speakAr(it.say); }, 250);
  }
}
function show() {
  const o = ecGet(), it = EX.list[EX.i], body = $("exBody"); body.textContent = "";
  $("exBar").style.width = Math.round(100 * EX.i / EX.list.length) + "%";
  $("exLeft").textContent = `${EX.i + 1}/${EX.list.length}`;
  const card = el("div", "ex-card"); prompt(it, card); body.appendChild(card);
  const inp = el("textarea", "ex-in"); inp.dir = "rtl"; inp.lang = "ar"; inp.rows = 2; inp.placeholder = "اُكْتُبْ هُنَا";
  inp.setAttribute("autocomplete", "off"); inp.setAttribute("autocorrect", "off"); inp.setAttribute("autocapitalize", "off"); inp.spellcheck = false;
  if (o.opt.kb === "rihal") inp.setAttribute("inputmode", "none");
  inp.value = EX.ans[EX.i] || "";
  inp.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); next(); } };
  body.appendChild(inp);
  const acts = el("div", "ex-acts");
  const kbt = el("button", "btn ghost ex-kbt", o.opt.kb === "rihal" ? "Clavier du téléphone" : "Clavier de Rihal");
  kbt.onclick = () => { const q = ecGet(); q.opt.kb = q.opt.kb === "rihal" ? "tel" : "rihal"; ecSet(q); EX.ans[EX.i] = inp.value; show(); };
  const skip = el("button", "btn", "Je ne sais pas"); skip.onclick = () => { inp.value = ""; next(); };
  const ok = el("button", "btn primary", EX.i < EX.list.length - 1 ? "Suivant ›" : "Corriger"); ok.onclick = next;
  acts.append(kbt, skip, ok); body.appendChild(acts);
  if (o.opt.kb === "rihal") body.appendChild(keyboard(inp));
  function next() { EX.ans[EX.i] = inp.value.trim(); EX.i++; if (EX.i < EX.list.length) show(); else results(); }
  setTimeout(() => { try { inp.focus({ preventScroll: true }); inp.setSelectionRange(inp.value.length, inp.value.length); } catch (_) {} }, 60);
}
// la correction, à la fin
function results() {
  EX.done = true;
  const o = ecGet(), now = Date.now();
  const R = EX.list.map((it, k) => ({ it, u: EX.ans[k] || "", r: judge(EX.ans[k] || "", it.ans, it.req) }));
  const apply = (key, st, sign) => { const s = o.s[key] || { ok: 0, ko: 0, at: 0 }; const d = st === "ok" ? [1, 0] : st === "presque" ? [0.5, 0.5] : [0, 1]; s.ok = Math.max(0, s.ok + sign * d[0]); s.ko = Math.max(0, s.ko + sign * d[1]); s.at = now; o.s[key] = s; };
  R.forEach(x => apply(x.it.key, x.r.st, 1));
  const score = () => R.reduce((s, x) => s + (x.r.st === "ok" ? 1 : x.r.st === "presque" ? 0.5 : 0), 0);
  const hist = { d: now, n: R.length, sc: score(), lab: EX.label || "" }; o.h.unshift(hist); o.h = o.h.slice(0, 30); ecSet(o);
  $("exBar").style.width = "100%"; $("exLeft").textContent = "";
  const body = $("exBody"); body.textContent = "";
  const wrap = el("div", "ex-res");
  const head = el("div", "ex-score");
  const draw = () => {
    head.textContent = "";
    const sc = score(), nOk = R.filter(x => x.r.st === "ok").length, nPr = R.filter(x => x.r.st === "presque").length, nKo = R.length - nOk - nPr;
    head.appendChild(el("b", null, `${String(sc).replace(".", ",")} / ${R.length}`));
    head.appendChild(el("span", null, [nOk && `${nOk} juste${nOk > 1 ? "s" : ""}`, nPr && `${nPr} presque`, nKo && `${nKo} à revoir`].filter(Boolean).join(" · ")));
  };
  draw(); wrap.appendChild(head);
  R.forEach((x, k) => {
    const row = el("div", "ex-item " + x.r.st);
    const top = el("div", "ex-it-top");
    top.appendChild(el("span", "ex-ico", x.r.st === "ok" ? "✓" : x.r.st === "presque" ? "≈" : "✗"));
    const q = el("div", "ex-it-q"); q.appendChild(el("b", null, `${k + 1}. ${TYPE[x.it.type][1]}`)); const qs = el("span", null, qText(x.it)); qs.dir = "auto"; q.appendChild(qs); top.appendChild(q);
    row.appendChild(top);
    const you = el("div", "ex-line"); you.appendChild(el("span", "ex-l", "Toi")); you.appendChild(x.u ? showParts(x.r, "you") : el("span", "x-empty", "(pas de réponse)")); row.appendChild(you);
    if (x.r.st !== "ok" || clean(x.u) !== clean(x.r.ans)) {
      const an = el("div", "ex-line"); an.appendChild(el("span", "ex-l", "Réponse"));
      const sa = showParts(x.r, "good"); sa.classList.add("tap"); sa.title = "Écouter"; sa.onclick = () => RA.speakAr(x.r.ans); an.appendChild(sa); row.appendChild(an);
    }
    const notes = [...x.r.notes]; if (x.r.st === "ok" && x.u && !MARK_RE.test(x.u)) notes.push("juste (sans voyelles : seules les lettres sont vérifiées)");
    if (x.it.type === "trou" && x.r.st !== "faux") notes.push("la terminaison dépend de la phrase : elle n'est pas notée ici");
    if (notes.length) row.appendChild(el("div", "ex-note", notes.join(" · ")));
    if (x.r.st !== "ok" && x.u) {
      const ov = el("button", "ex-ov", "J'avais juste ✓"); ov.title = "La réponse est juste autrement (autre ordre, autre mot correct…)";
      ov.onclick = () => { apply(x.it.key, x.r.st, -1); x.r.st = "ok"; apply(x.it.key, "ok", 1); hist.sc = score(); ecSet(o); row.className = "ex-item ok"; row.querySelector(".ex-ico").textContent = "✓"; ov.remove(); draw(); };
      row.appendChild(ov);
    }
    wrap.appendChild(row);
  });
  body.appendChild(wrap);
  const acts = el("div", "ex-acts end");
  const miss = R.filter(x => x.r.st !== "ok").map(x => x.it);
  if (miss.length) { const re = el("button", "btn", `Refaire mes erreurs (${miss.length})`); re.onclick = () => { const l = R.filter(x => x.r.st !== "ok").map(x => x.it); runList(shuffle(l.slice()), "Erreurs"); }; acts.appendChild(re); }
  const fin = el("button", "btn primary", "Terminer"); fin.onclick = close; acts.appendChild(fin);
  body.appendChild(acts);
}
function qText(it) {
  const v = it.v;
  switch (it.type) {
    case "mot": return v.f;
    case "trou": return v.t || v.f;
    case "plur": return `pluriel de ${v.a} (${v.f})`;
    case "art": return `avec l'article : ${v.a} (${v.f})`;
    case "fem": return `${it.def} … (${it.adj.a})`;
    case "pos": return `${it.lab} : ${v.a}`;
    case "trad": return it.ex.f;
    case "dict": return "dictée";
  }
  return "";
}

/* ---------- l'onglet Écrit ---------- */
function view(v, o) {
  v.appendChild(RA.whereBox(o, window.renderArabe));
  const e = ecGet(), lv = lvlOf(o);
  const scope = e.opt.scope === "lecon" ? [lv] : lessonsUpTo(lv);
  const all = buildItems(scope, lv), count = {}; all.forEach(x => { count[x.type] = (count[x.type] || 0) + 1; });
  const box = el("div", "fc-hero");
  const t = el("div", "ard-top"); const tl = el("div", "c-main"); tl.appendChild(el("b", null, "Exercices écrits")); tl.appendChild(el("span", null, "Sans IA, corrigés à la fin. Ce que tu rates revient plus souvent.")); t.appendChild(tl); box.appendChild(t);
  const sg = el("div", "seg");
  [["lecon", `Leçon ${lv.n}`], ["upto", lv.t > 1 ? `Jusqu'à T${lv.t} L${lv.n}` : `Leçons 1 à ${lv.n}`]].forEach(([k, lab]) => { const b = el("button", e.opt.scope === k ? "on" : null, lab); b.onclick = () => { const q = ecGet(); q.opt.scope = k; ecSet(q); window.renderArabe(); }; sg.appendChild(b); });
  box.appendChild(sg);
  const sn = el("div", "seg");
  [10, 15, 20].forEach(n => { const b = el("button", e.opt.n === n ? "on" : null, `${n} exercices`); b.onclick = () => { const q = ecGet(); q.opt.n = n; ecSet(q); window.renderArabe(); }; sn.appendChild(b); });
  box.appendChild(sn);
  const usable = Object.keys(count).filter(k => e.opt.types[k]).reduce((s, k) => s + count[k], 0);
  const go = el("button", "btn primary", usable ? "Commencer" : "Aucun exercice avec ces choix");
  go.disabled = !usable; go.onclick = () => start({ lessons: scope, lv, label: e.opt.scope === "lecon" ? `Leçon ${lv.n}` : `Leçons 1 à ${lv.n}` });
  box.appendChild(go);
  v.appendChild(box);
  // types d'exercices
  v.appendChild(el("div", "group-h", "Types d'exercices"));
  const g = el("div", "group");
  TYPES.forEach(([k, lab, sub, min]) => {
    const n = count[k] || 0;
    const c = el("label", "cell plain" + (n ? "" : " off")); const m = el("span", "c-main"); m.appendChild(el("b", null, lab));
    m.appendChild(el("span", null, n ? sub : k === "dict" ? "Pas de voix arabe sur l'appareil (Réglages › Synthèse vocale : ajoute l'arabe)" : min && lv.t === 1 && lv.n < min ? `À partir de la leçon ${min} (c'est là qu'on l'apprend)` : "Rien dans ces leçons"));
    c.appendChild(m);
    const s = el("span", "switch"); const i = el("input"); i.type = "checkbox"; i.checked = !!e.opt.types[k] && !!n; i.disabled = !n;
    i.onchange = () => { const q = ecGet(); q.opt.types[k] = i.checked; ecSet(q); window.renderArabe(); };
    s.appendChild(i); s.appendChild(el("i")); c.appendChild(s); g.appendChild(c);
  });
  const kb = el("label", "cell plain"); const km = el("span", "c-main"); km.appendChild(el("b", null, "Clavier de Rihal")); km.appendChild(el("span", null, "Les lettres et les voyelles à portée de doigt. Sinon, le clavier arabe du téléphone.")); kb.appendChild(km);
  const ks = el("span", "switch"); const ki = el("input"); ki.type = "checkbox"; ki.checked = e.opt.kb === "rihal"; ki.onchange = () => { const q = ecGet(); q.opt.kb = ki.checked ? "rihal" : "tel"; ecSet(q); }; ks.appendChild(ki); ks.appendChild(el("i")); kb.appendChild(ks); g.appendChild(kb);
  v.appendChild(g);
  v.appendChild(el("p", "group-f", "Correction : les lettres d'abord. Les voyelles sont vérifiées là où tu les écris (sans voyelles, un mot aux bonnes lettres compte juste). « Presque » : une voyelle, une chadda ou la hamza à revoir. Une réponse juste autrement (autre ordre des mots…) ? Touche « J'avais juste »."));
  // historique et points faibles
  const weak = Object.values(e.s).filter(s => s.ko > s.ok).length;
  if (e.h.length || weak) {
    v.appendChild(el("div", "group-h", "Tes dernières séries"));
    const gh = el("div", "group");
    e.h.slice(0, 5).forEach(h => {
      const r = el("div", "cell plain"); const m = el("span", "c-main");
      m.appendChild(el("b", null, `${String(h.sc).replace(".", ",")} / ${h.n}`)); m.appendChild(el("span", null, `${new Date(h.d).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}${h.lab ? " · " + h.lab : ""}`));
      r.appendChild(m); gh.appendChild(r);
    });
    v.appendChild(gh);
    if (weak) v.appendChild(el("p", "group-f", `${weak} point${weak > 1 ? "s" : ""} faible${weak > 1 ? "s" : ""} : ils reviennent plus souvent dans les séries.`));
  }
}
window.RihalEcrit = { view, start: ({ t, n }) => start({ lessons: [{ t, n }], lv: { t, n }, label: `Leçon ${n}` }), judge, defOf, femOf, posOf, buildItems, clean };
// (l'onglet a pu être affiché avant que ce fichier soit chargé)
if (/^#arabe$/.test(location.hash) && arGet().seg === "ecrit" && window.renderArabe) window.renderArabe();
})();
