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
const fcSet = o => { try { localStorage.setItem(FC_LS, JSON.stringify(o)); } catch (_) {} };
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
  const now = Date.now(), endDay = today0() + DAYMS + 4 * 3600e3;
  let due = 0, learned = 0, fresh = 0;
  for (const c of pool) for (const id of ids(c, o)) {
    const st = o.c[id];
    if (!st) { fresh++; continue; }
    if (st.s === "rev" && st.iv >= 21) learned++;
    if ((st.s === "learn" && st.due <= now + 20 * MIN) || (st.s === "rev" && st.due <= endDay)) due++;
  }
  const doneNew = o.day.d === dayKey() ? o.day.n : 0;
  return { due, learned, fresh, newToday: Math.min(fresh, Math.max(0, o.opt.nd - doneNew)), total: pool.length };
}
// une carte = image → arabe ; et, si demandé, aussi arabe → image
const ids = (c, o) => o.opt.rev ? [c.id, c.id + "|r"] : [c.id];

/* ---------- images : émoji (si l'appareil les a) ou petits dessins ---------- */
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
const hasImg = v => !!v.i && (v.i.startsWith("svg:") ? !!MD.SVG[v.i.slice(4)] : emojiOk(v.i));
function imgEl(v, cls) {
  const box = el("div", "fc-img" + (cls ? " " + cls : ""));
  if (v.i.startsWith("svg:")) box.innerHTML = MD.SVG[v.i.slice(4)];
  else { box.textContent = v.i; const n = window.Intl && Intl.Segmenter ? [...new Intl.Segmenter("fr", { granularity: "grapheme" }).segment(v.i)].length : Array.from(v.i).length; box.classList.add(n >= 5 ? "n5" : n >= 3 ? "n3" : n === 2 ? "n2" : "n1"); }
  return box;
}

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
  const seg = el("div", "seg ar-seg");
  [["lecons", "Leçons"], ["cartes", "Cartes"], ["ia", "Assistant"]].forEach(([k, lab]) => { const b = el("button", k === o.seg ? "on" : null, lab); b.onclick = () => { o.seg = k; arSet(o); renderArabe(); }; seg.appendChild(b); });
  v.appendChild(seg);
  if (o.seg === "cartes") cardsView(v, o); else if (o.seg === "ia") iaView(v, o); else lessonsView(v, o);
}
window.renderArabe = renderArabe;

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
  v.appendChild(el("div", "group-h", `Les mots de la leçon · ${pool.length}`));
  const go = el("button", "btn primary ar-go", "Réviser ces mots en cartes"); go.onclick = () => startSession({ pool, lesson: { t, n } }); v.appendChild(go);
  const grid = el("div", "mini-grid");
  pool.forEach(c => {
    const b = el("button", "mini" + (fc.c[c.id] ? " seen" : ""));
    if (hasImg(c.v)) b.appendChild(imgEl(c.v, "sm")); else b.appendChild(el("span", "mini-txt", c.v.f));
    const w = ar("span", "mini-ar", c.v.a); b.appendChild(w);
    const fr = el("span", "mini-fr", c.v.f); b.appendChild(fr);
    b.onclick = () => { b.classList.toggle("open"); speakAr(c.v.a); };
    grid.appendChild(b);
  });
  v.appendChild(grid);
  v.appendChild(el("p", "group-f", "Touche un mot pour l'entendre et voir sa traduction."));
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
  mots: { type: "ARRAY", items: { type: "OBJECT", properties: { a: { type: "STRING" }, f: { type: "STRING" }, i: { type: "STRING" }, c: { type: "STRING" }, t: { type: "STRING" }, p: { type: "STRING" } }, required: ["a", "f", "i"] } }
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
3) "mots" : les 10 à 30 mots nouveaux importants de cette leçon, chacun avec "a" (arabe entièrement vocalisé, au singulier indéfini pour un nom), "f" (sens en français, court), "p" (pluriel vocalisé si c'est un nom, sinon ""), "i" (UN à TROIS émojis qui représentent clairement la chose, sans ambiguïté — chaîne vide si le mot est abstrait ou ne se dessine pas : verbes abstraits, particules, notions ; ne représente JAMAIS Allah, un prophète, un ange ni un être humain sacré), "c" (si "i" est vide : une petite phrase arabe vocalisée où le mot est remplacé par « … », sinon ""), "t" (traduction française de cette phrase complète, ou "").`;
    try {
      const r = await IA.json(prompt, IA_SCHEMA, { temp: 0.3, timeout: 90000 });
      const L = { t: String(r.titre || `Leçon ${n}`).slice(0, 80), k: r.motcle || "", f: (r.fiche || []).map(b => [b.h, b.p, (b.ex || []).map(e => [e.ar, e.fr])]), v: (r.mots || []).filter(x => x && x.a && x.f).map(x => ({ a: x.a, f: x.f, ...(x.i ? { i: x.i } : {}), ...(x.c && x.c.includes("…") ? { c: x.c, t: x.t || "" } : {}), ...(x.p ? { p: x.p } : {}) })), at: Date.now() };
      if (!L.f.length || !L.v.length) throw new Error("réponse incomplète");
      const g = iaGet(); g[t + ":" + n] = L; iaSet(g); renderArabe();
    } catch (e) { btn.disabled = false; msg.textContent = "Ça n'a pas marché : " + (e.message || e) + ". Réessaie."; }
  };
}

/* ---------- Cartes ---------- */
function cardsView(v, o) {
  v.appendChild(whereBox(o, renderArabe));
  const fc = fcGet(), pool = poolUpTo(o), k = counts(pool, fc);
  const hero = el("div", "fc-hero");
  const nums = el("div", "fc-nums");
  [[k.due, "à revoir"], [k.newToday, "nouvelles"], [k.learned, "bien sues"]].forEach(([x, lab]) => { const d = el("div"); d.appendChild(el("b", null, String(x))); d.appendChild(el("span", null, lab)); nums.appendChild(d); });
  hero.appendChild(nums);
  const go = el("button", "btn primary", k.due + k.newToday ? "Commencer" : "Rien à faire pour l'instant ✓");
  go.disabled = !(k.due + k.newToday); go.onclick = () => startSession({ pool });
  hero.appendChild(go);
  hero.appendChild(el("p", "fc-how", "Tu vois l'image : dis le mot arabe à voix haute, puis retourne la carte. Pour les mots qu'on ne peut pas dessiner, une petite phrase à compléter."));
  v.appendChild(hero);
  const L = Math.max(1, Math.min(NT[o.tome], o.lessons[o.tome] || 1));
  v.appendChild(el("p", "group-f", `${k.total} mots en jeu : ${o.tome > 1 ? `les tomes 1${o.tome > 2 ? " et 2" : ""} et ` : ""}les leçons 1 à ${L} du tome ${o.tome}.${k.fresh ? ` Encore ${k.fresh} jamais vus.` : ""}`));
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
}

/* ---------- séance de cartes ---------- */
let FC = null;
function startSession({ pool, lesson: les = null }) {
  const o = fcGet(), now = Date.now(), endDay = today0() + DAYMS + 4 * 3600e3;
  const due = [], fresh = [];
  for (const c of pool) for (const id of ids(c, o)) {
    const st = o.c[id];
    if (!st) fresh.push({ ...c, id, r: id.endsWith("|r") });
    else if ((st.s === "learn" && st.due <= now + 20 * MIN) || (st.s === "rev" && st.due <= endDay)) due.push({ ...c, id, r: id.endsWith("|r") });
  }
  due.sort((a, b) => o.c[a.id].due - o.c[b.id].due);
  const doneNew = o.day.d === dayKey() ? o.day.n : 0;
  // (dans la page d'une leçon : toutes ses cartes, sans limite du jour) ; une carte inversée vient après la carte d'image
  const nNew = les ? fresh.length : Math.max(0, o.opt.nd - doneNew) * (o.opt.rev ? 2 : 1);
  // (dans chaque leçon : d'abord les mots en image, puis ceux à trouver dans une phrase)
  const rank = c => (c.t * 100 + c.n) * 4 + (c.r ? 3 : hasImg(c.v) ? 0 : c.v.c ? 1 : 2);
  const newQ = fresh.map((c, i) => [c, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(x => x[0]).slice(0, nNew);
  if (!due.length && !newQ.length) { alert(les ? "Tu as déjà vu toutes les cartes de cette leçon aujourd'hui ✓" : "Rien à revoir pour l'instant ✓"); return; }
  FC = { due, newQ, learn: [], done: 0, total: due.length + newQ.length, cur: null, flipped: false, n: 0, les };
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
function fcClose() { const d = $("fc"); if (d) d.hidden = true; document.body.classList.remove("fc-on"); FC = null; try { speechSynthesis.cancel(); } catch (_) {} if (/^#arabe/.test(location.hash) || location.hash === "") renderArabe(); }
function fcPick() {
  const now = Date.now();
  FC.learn.sort((a, b) => fcGet().c[a.id].due - fcGet().c[b.id].due);
  if (FC.learn.length && fcGet().c[FC.learn[0].id].due <= now) return FC.learn.shift();
  // une nouvelle toutes les 3 révisions environ
  if (FC.newQ.length && (!FC.due.length || FC.n % 3 === 2)) return FC.newQ.shift();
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
  const c = FC.cur, v = c.v, card = $("fcCard"), st = fcGet().c[c.id];
  card.textContent = ""; card.onclick = null;
  const back = el("div", "fc-back");
  if (hasImg(v)) back.appendChild(imgEl(v, "sm"));
  const w = ar("button", "fc-word", v.a); w.onclick = () => speakAr(v.a); back.appendChild(w);
  if (v.p) back.appendChild(ar("div", "fc-pl", "ج " + v.p));
  back.appendChild(el("div", "fc-fr", v.f));
  if (v.c) { back.appendChild(ar("div", "fc-ctx", filled(v))); if (v.t) back.appendChild(el("div", "fc-tr", v.t)); }
  const src = el("div", "fc-src", `Tome ${c.t} · leçon ${c.n}`); back.appendChild(src);
  card.appendChild(back);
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
  if (!was) { if (o.day.d !== dayKey()) o.day = { d: dayKey(), n: 0 }; if (!c.r) o.day.n++; }
  fcSet(o);
  if (o.c[c.id].s === "learn") FC.learn.push(c); else FC.done++;
  fcNext();
}
function fcEnd() {
  const card = $("fcCard"), acts = $("fcActs");
  const o = fcGet(), next = Object.values(o.c).filter(s => s.due > Date.now()).sort((a, b) => a.due - b.due)[0];
  const end = el("div", "fc-end");
  end.appendChild(el("div", "fc-end-ico", "✓"));
  end.appendChild(el("b", null, FC.les ? `Leçon ${FC.les.n} : c'est fait !` : "Fini pour aujourd'hui !"));
  end.appendChild(el("p", null, `${FC.done} carte${FC.done > 1 ? "s" : ""} revue${FC.done > 1 ? "s" : ""}.${next ? " Les prochaines reviennent " + (next.due - Date.now() < DAYMS ? "demain" : "dans " + Math.round((next.due - Date.now()) / DAYMS) + " jours") + "." : ""}`));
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

window.RihalArabe = { lesson, poolUpTo, grade, counts, emojiOk, speakAr, startSession };
// (l'onglet a pu être demandé avant que ce fichier soit chargé)
if (/^#arabe/.test(location.hash) && $("arabe") && !$("arabe").hidden) renderArabe();
})();
