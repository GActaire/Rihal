// Rihal — interface (le calcul se fait dans worker.js)
(function () {
if (window.__miroirApp) return;
window.__miroirApp = true;
const SR = 16000, HOP = 160;
const $ = id => document.getElementById(id);
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
const AR_RUN = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]+(?:[\s\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]*[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF])?/g;
function rich(e, t) { // ajoute t à e, les passages arabes dans la police du mushaf
  t = String(t == null ? "" : t); let at = 0;
  for (const m of t.matchAll(AR_RUN)) { if (m.index > at) e.appendChild(document.createTextNode(t.slice(at, m.index))); const b = document.createElement("bdi"); b.className = "arq"; b.dir = "rtl"; b.textContent = m[0]; e.appendChild(b); at = m.index + m[0].length; }
  if (at < t.length) e.appendChild(document.createTextNode(t.slice(at)));
  return e;
}
const elr = (tag, cls, txt) => rich(el(tag, cls), txt);
const pad3 = n => String(n).padStart(3, "0");
const fsec = f => (f * HOP + 200) / SR;
const store = { get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (_) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} } };

const COUNTS = [7,286,200,176,120,165,206,75,129,109,123,111,43,52,99,128,111,110,98,135,112,78,118,64,77,227,93,88,69,60,34,30,73,54,45,83,182,88,75,85,54,53,89,59,37,35,38,29,18,45,60,49,62,55,78,96,29,22,24,13,14,11,11,18,12,12,30,52,52,44,28,28,20,56,40,31,50,40,46,42,29,19,36,25,22,17,19,26,30,20,15,21,11,8,8,19,5,8,8,11,11,8,3,9,5,4,7,3,6,3,5,4,5,6];
const API = "https://api.quran.com/api/v4";
// Récitateurs de référence, reconnus pour la rigueur de leur tajwid (minutage mot à mot fourni par quran.com)
const RECITERS = [
  { id: 6, name: "Mahmoud Khalil al-Husary", short: "al-Husary", folder: "Husary_64kbps" },
  { id: 12, name: "al-Husary, version enseignement (lente)", short: "al-Husary lent", folder: "Husary_Muallim_128kbps" },
  { id: 9, name: "Muhammad Siddiq al-Minshawi (murattal)", short: "al-Minshawi", folder: "Minshawy_Murattal_128kbps" },
  { id: 2, name: "Abdul Basit Abdus Samad (murattal)", short: "Abdul Basit", folder: "Abdul_Basit_Murattal_64kbps" },
  // récitateurs ajoutés depuis 3 bases ouvertes de minutage mot à mot (voir data/ref/SOURCES.txt)
  { id: 101, name: "Mishary al-Afasy (base quran-align)", short: "al-Afasy", folder: "Alafasy_128kbps", ref: "alafasy" },
  { id: 102, name: "Abdullah Basfar (base Quranic Universal Audio)", short: "Basfar", ref: "basfar", surah: true },
  { id: 103, name: "Muhammad al-Luhaidan (base quran-word-timings)", short: "al-Luhaidan", ref: "luhaidan", surah: true }
];
const recInfo = id => RECITERS.find(r => r.id === id) || RECITERS[0];
const settings = () => ({ rec: 6, multi: true, asr: true, tajweed: false, repGoal: 0, strict: "auto", ...store.get("settings", {}) });
const saveSettings = p => store.set("settings", { ...settings(), ...p });

let chapters = [], S = null, cur = 0, ctx = null, playing = null, calibMode = false;
let wordEls = [], veEls = [], results = [], usrBufs = [];
let rec = null, listen = null, pendingStart = false;
// numéro de la récitation en cours (ou de la dernière) : l'analyse de la reconnaissance arrive souvent juste après la
// fermeture du micro, elle doit compter pour cette récitation-là, et pas pour la suivante
let recGen = 0;
const worker = new Worker("worker.js?v=22");

/* ---------- petite base locale (IndexedDB) ---------- */
let dbp = null;
function idb() {
  if (dbp) return dbp;
  dbp = new Promise(res => {
    try { const r = indexedDB.open("husary", 1); r.onupgradeneeded = () => r.result.createObjectStore("ayat"); r.onsuccess = () => res(r.result); r.onerror = () => res(null); }
    catch (e) { res(null); }
  });
  return dbp;
}
async function dbOp(mode, fn) {
  const db = await idb(); if (!db) return null;
  return new Promise(res => {
    try { const tx = db.transaction("ayat", mode), rq = fn(tx.objectStore("ayat")); tx.oncomplete = () => res(rq && rq.result); tx.onerror = () => res(null); }
    catch (e) { res(null); }
  });
}
const dbGet = k => dbOp("readonly", st => st.get(k));
const dbPut = (k, v) => dbOp("readwrite", st => st.put(v, k));

/* ---------- texte du Coran et minutage (quran.com), gardés sur l'appareil ---------- */
async function getJSON(u) { const r = await fetch(u); if (!r.ok) throw new Error(r.status); return r.json(); }
async function loadChapters() {
  const hit = await dbGet("chapters"); if (hit) return hit;
  let list = null;
  try {
    const d = await getJSON(`${API}/chapters?language=fr`);
    list = d.chapters.map(c => ({ id: c.id, n: c.name_simple, a: c.name_arabic, fr: c.translated_name.name, c: c.verses_count }));
  } catch (e) {
    try {
      const d = await getJSON("https://api.alquran.cloud/v1/surah");
      list = d.data.map(c => ({ id: c.number, n: c.englishName, a: c.name.replace(/^سُورَةُ\s*/, ""), fr: c.englishNameTranslation, c: c.numberOfAyahs }));
    } catch (e2) { return null; }
  }
  dbPut("chapters", list);
  return list;
}
async function loadText(id) {
  const hit = await dbGet("t6:" + id); if (hit) return hit;
  const old = await dbGet("t5:" + id); // ancienne version gardée sur l'appareil (sans le mot à mot) : secours hors connexion
  let data = null;
  try {
    const verses = []; let page = 1;
    for (;;) {
      const d = await getJSON(`${API}/verses/by_chapter/${id}?words=true&word_fields=text_uthmani,line_number,page_number&word_translation_language=fr&fields=page_number&per_page=50&page=${page}`);
      verses.push(...d.verses);
      if (!d.pagination || !d.pagination.next_page) break;
      page = d.pagination.next_page;
    }
    data = { id, v: verses.map(x => {
      const words = x.words.filter(w => w.char_type_name === "word"), end = x.words.find(w => w.char_type_name === "end");
      return { k: pad3(id) + pad3(x.verse_number), n: x.verse_number, p: x.page_number, w: words.map(w => [w.text_uthmani, w.page_number, w.line_number, w.translation && w.translation.text || ""]), e: end ? [end.text_uthmani, end.page_number, end.line_number] : null };
    }) };
    // langue du mot à mot (quran.com donne l'anglais quand le français n'existe pas pour ce mot)
    const lw = verses.flatMap(x => x.words).find(w => w.translation && w.translation.language_name);
    data.gl = lw ? lw.translation.language_name : "";
  } catch (e) {
    if (old) return old;
    // secours : texte seul (sans les lignes du mushaf)
    try {
      const d = await getJSON(`https://api.alquran.cloud/v1/surah/${id}/quran-uthmani`);
      const basm = /^بِسْمِ\s+ٱللَّهِ\s+ٱلرَّحْمَٰنِ\s+ٱلرَّحِيمِ\s*/;
      data = { id, v: d.data.ayahs.map((a, k) => {
        const txt = (k === 0 && id !== 1) ? a.text.replace(basm, "") : a.text;
        return { k: pad3(id) + pad3(a.numberInSurah), n: a.numberInSurah, p: a.page, w: txt.split(/\s+/).filter(Boolean).map(t => [t, a.page, null]), e: [String(a.numberInSurah), a.page, null] };
      }) };
    } catch (e2) { return null; }
  }
  if (data && data.v.length) dbPut((data.gl != null ? "t6:" : "t5:") + id, data);
  return data;
}
// minutage mot à mot + adresse de l'audio, pour un récitateur
async function loadRec(id, rec) {
  const hit = await dbGet(`r5:${rec}:${id}`); if (hit) return hit;
  const out = {}; let sp = 1;
  try {
    for (;;) {
      const d = await getJSON(`${API}/recitations/${rec}/by_chapter/${id}?fields=segments&per_page=50&page=${sp}`);
      for (const a of d.audio_files) {
        let u = a.url || "";
        if (u.startsWith("//")) u = "https:" + u; else if (u && !/^https?:/.test(u)) u = "https://verses.quran.com/" + u;
        out[a.verse_key] = { s: (a.segments || []).map(x => [x[0], x[1], x[2], x[3]]), u };
      }
      if (!d.pagination || !d.pagination.next_page) break;
      sp = d.pagination.next_page;
    }
  } catch (e) { if (!Object.keys(out).length) return null; }
  dbPut(`r5:${rec}:${id}`, out);
  return out;
}
async function ensureRec(rec) {
  if (!S) return;
  S.recs = S.recs || {};
  if (S.recs[rec]) return S.recs[rec];
  S.recs[rec] = (async () => {
    const info = recInfo(rec);
    if (info.ref) {
      for (const sid of S.sur) {
        let d = null; try { const r = await fetch(`data/ref/${info.ref}/${sid}.json`); if (r.ok) d = await r.json(); } catch (e) {}
        for (const V of S.v) if (+V.k.slice(0, 3) === sid) {
          V.r = V.r || {};
          const x = d && d.v[String(V.n)];
          const segs = x ? x[2].filter(q => q[1] <= V.w.length) : [];
          V.r[rec] = { s: segs, u: "", span: x && x[0] != null ? [x[0], x[1]] : null, su: d && d.u };
        }
      }
      return;
    }
    for (const sid of S.sur) {
      const d = await loadRec(sid, rec);
      for (const V of S.v) if (+V.k.slice(0, 3) === sid) {
        V.r = V.r || {};
        const x = d && d[`${sid}:${V.n}`];
        V.r[rec] = { s: x ? x.s : [], u: x ? x.u : "" };
      }
    }
  })();
  return S.recs[rec];
}

/* ---------- audio d'al-Husary (64 kb/s : même minutage que quran.com) ---------- */
async function getAudio(rec, k, url) {
  const id = `a:${rec}:${k}`;
  const hit = await dbGet(id);
  if (hit) return hit;
  const folder = recInfo(rec).folder;
  const urls = [url, `https://everyayah.com/data/${folder}/${k}.mp3`, `https://mirrors.quranicaudio.com/everyayah/${folder}/${k}.mp3`].filter(Boolean);
  for (const u of urls) {
    try { const r = await fetch(u, { mode: "cors" }); if (r.ok) { const b = await r.blob(); if (b.size > 1500) { dbPut(id, b); return b; } } } catch (e) {}
  }
  return null;
}
// fichier d'une sourate entière (bases par sourate) : téléchargé une fois, gardé sur l'appareil, décodé une fois
const surahDec = new Map();
async function surahSlice(rec, sid, url, span) {
  const key = rec + ":" + sid;
  if (!surahDec.has(key)) surahDec.set(key, (async () => {
    const id = `as:${rec}:${sid}`;
    let blob = await dbGet(id);
    if (!blob) {
      try { const r = await fetch(url, { mode: "cors" }); if (!r.ok) return null; const n = +r.headers.get("content-length") || 0; if (n > 30e6) return null; blob = await r.blob(); if (blob.size > 30e6) return null; dbPut(id, blob); } catch (e) { return null; }
    }
    return decode(blob);
  })().catch(() => null));
  const d = await surahDec.get(key); if (!d) { surahDec.delete(key); return null; }
  const sr = d.buf.sampleRate, a = Math.max(0, Math.floor(span[0] / 1000 * sr)), z = Math.min(d.buf.length, Math.ceil(span[1] / 1000 * sr));
  if (z - a < sr * 0.3) return null;
  const c = audioCtx(), buf = c.createBuffer(d.buf.numberOfChannels, z - a, sr);
  for (let ch = 0; ch < d.buf.numberOfChannels; ch++) buf.copyToChannel(d.buf.getChannelData(ch).subarray(a, z), ch);
  const x16 = d.x16.slice(Math.floor(span[0] / 1000 * SR), Math.ceil(span[1] / 1000 * SR));
  return { buf, x16 };
}
function audioCtx() { ctx = ctx || new (window.AudioContext || window.webkitAudioContext)(); return ctx; }
async function decode(blob) {
  const c = audioCtx();
  const arr = await blob.arrayBuffer();
  const buf = await new Promise((res, rej) => { const p = c.decodeAudioData(arr, res, rej); if (p && p.catch) p.catch(rej); });
  const off = new OfflineAudioContext(1, Math.max(1, Math.ceil(buf.duration * SR)), SR);
  const src = off.createBufferSource(); src.buffer = buf; src.connect(off.destination); src.start();
  const r = await off.startRendering();
  return { buf, x16: r.getChannelData(0) };
}

// minutage des mots (en trames de 10 ms), pour la lumière pendant l'écoute
function wordTimes(V, rec) {
  const wt = [], n = V.w.length, segs = (V.r && V.r[rec] && V.r[rec].s) || [];
  for (const [w0, w1, m0, m1] of segs) { const k = Math.max(1, w1 - w0); for (let w = w0; w < w1; w++) wt[w] = [m0 / 10 + (m1 - m0) / 10 * (w - w0) / k, m0 / 10 + (m1 - m0) / 10 * (w - w0 + 1) / k]; }
  for (let w = 0; w < n; w++) if (!wt[w]) { const p = wt[w - 1] || [0, 0]; wt[w] = [p[1], p[1] + 30]; }
  return wt;
}
function wordAtT(wt, f, total) {
  if (!wt.length) return { w: -1, f: 0 };
  if (!(wt[wt.length - 1][1] > 0) && total) { const w = Math.min(wt.length - 1, Math.floor(f / total * wt.length)); return { w, f: (f / total * wt.length) % 1 }; }
  if (f < wt[0][0]) return { w: 0, f: 0 };
  for (let w = 0; w < wt.length; w++) {
    const [s, e] = wt[w];
    if (f <= e) return { w, f: Math.max(0, Math.min(1, (f - s) / Math.max(1, e - s))) };
    if (w + 1 < wt.length && f < wt[w + 1][0]) return { w, f: 1 };
  }
  return { w: wt.length - 1, f: 1 };
}

/* préparation des versets : audio décodé ici, référence calculée dans le worker */
const prep = new Map(), bufs = new Map();
// le récitateur de référence, aussi écouté par la reconnaissance : elle juge tes lettres et tes durées par rapport à lui
const refX = new Map();
function sendRef(key) {
  const x = refX.get(key); if (!x || !AS.w) return;
  const [r, k] = key.split("|");
  const c = new Float32Array(x);
  AS.w.postMessage({ t: "ref", rec: +r, s: +k.slice(0, 3), a: +k.slice(3), x16: c }, [c.buffer]);
}
// exigence : choisie, ou automatique (exigeante, puis très exigeante quand tes derniers versets sont presque tous justes)
const LEVEL_NAME = { 1: "normale", 2: "exigeante", 3: "très exigeante" };
function strictLevel() {
  const v = settings().strict || "auto";
  if (v !== "auto") return Math.max(1, Math.min(3, +v || 2));
  const P = store.get("prog", {}), recent = Object.values(P).filter(e => e && e.d).sort((a, b) => a.d < b.d ? 1 : a.d > b.d ? -1 : 0).slice(0, 40);
  return recent.length >= 20 && recent.filter(e => e.st === 0).length / recent.length >= 0.85 ? 3 : 2;
}
function sendLevel() { if (AS.w) AS.w.postMessage({ t: "level", v: strictLevel() }); }
const keyOf = (vi, rec) => `${rec || settings().rec}|${S.v[vi].k}`;
function prepVerse(vi, rec) {
  rec = rec || settings().rec;
  if (!S || vi < 0 || vi >= S.v.length) return Promise.resolve(null);
  const key = keyOf(vi, rec);
  if (prep.has(key)) return prep.get(key);
  const V = S.v[vi];
  const p = (async () => {
    await ensureRec(rec);
    const R = (V.r && V.r[rec]) || { s: [], u: "" };
    let buf, x16;
    if (R.span && R.su) { // récitation enregistrée par sourate : on découpe le verset dans le fichier de la sourate
      const sl = await surahSlice(rec, +V.k.slice(0, 3), R.su, R.span); if (!sl) return null;
      ({ buf, x16 } = sl);
    } else {
      if (recInfo(rec).ref && !R.s.length) return null;
      const blob = await getAudio(rec, V.k, R.u); if (!blob) return null;
      ({ buf, x16 } = await decode(blob));
    }
    bufs.set(key, buf);
    const copy = new Float32Array(x16);
    if (rec === settings().rec) { refX.set(key, x16); while (refX.size > 8) refX.delete(refX.keys().next().value); sendRef(key); }
    worker.postMessage({ t: "prep", key, x16: copy, words: V.w.map(x => x[0]), segs: R.s }, [copy.buffer]);
    return { buf, wt: wordTimes(V, rec) };
  })().catch(() => null);
  prep.set(key, p);
  p.then(v => { p.settled = true; if (!v && prep.get(key) === p) prep.delete(key); });
  return p;
}
// verset courant + suivants, pour le récitateur principal (et les autres si bilan croisé)
function prepAround(vi) {
  const st = settings();
  for (let k = 0; k <= 3; k++) prepVerse(vi + k, st.rec);
  if (st.multi) RECITERS.filter(r => r.id !== st.rec && r.id !== 12).forEach(r => { prepVerse(vi, r.id); prepVerse(vi + 1, r.id); });
}

/* ---------- accueil ---------- */
function tile(c) {
  const b = el("button", "tile");
  if (store.get("done", {})[c.id]) b.classList.add("done");
  b.appendChild(el("span", "star", String(c.id)));
  const nm = el("span", "tile-name");
  nm.appendChild(el("b", null, c.n));
  nm.appendChild(el("span", null, `${c.fr} · ${c.c} versets`));
  b.appendChild(nm);
  b.appendChild(el("span", "ar-name", c.a || ""));
  b.onclick = () => { location.hash = "s" + c.id; };
  return b;
}
function renderHome() {
  updateAutoBtn();
  const q = $("q").value.trim().toLowerCase();
  const norm = s => (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ'ʿʾ-]/g, "");
  const nq = norm(q);
  const grid = $("grid"); grid.textContent = "";
  chapters.filter(c => !q || String(c.id) === q || norm(c.n).includes(nq) || norm(c.fr).includes(nq) || (c.a || "").includes(q)).forEach(c => grid.appendChild(tile(c)));
  if (!grid.children.length) grid.appendChild(el("p", "empty", "Aucune sourate ne correspond."));
  const last = store.get("last", null), r = $("resume"), lc = (store.get("lv", {}) || {}).cur;
  if (lc && !lc.off && chapters[lc.s - 1]) { // apprentissage en cours : on y revient directement
    const c = chapters[lc.s - 1];
    r.hidden = false; r.textContent = "";
    const t = el("span"); t.appendChild(el("span", "rs-k", "Reprendre l'apprentissage")); t.appendChild(el("b", null, `${c.n}, verset ${lc.a}`));
    r.appendChild(t); r.appendChild(el("span", "ar-name", c.a || ""));
    r.onclick = () => lvGo(c.id, lc.a);
  } else if (last && chapters[last.s - 1]) {
    const c = chapters[last.s - 1];
    r.hidden = false; r.textContent = "";
    const t = el("span"); t.appendChild(el("span", "rs-k", "Reprendre")); t.appendChild(el("b", null, `${c.n}, verset ${last.v + 1}`));
    r.appendChild(t); r.appendChild(el("span", "ar-name", c.a || ""));
    r.onclick = () => { location.hash = "s" + c.id; };
  } else r.hidden = true;
}
/* ---------- Réglages ---------- */
function renderReglages() {
  const st = settings(), sel = $("recSel");
  if (!sel.options.length) RECITERS.forEach(r => { const o = el("option", null, r.short || r.name); o.value = r.id; sel.appendChild(o); });
  sel.value = st.rec; $("multi").checked = !!st.multi;
  hifzCard(); objCard(); asrUi(); vxCard();
  const v = store.get("voice", null), cs = $("calibState");
  cs.textContent = v ? `Étalonnée le ${new Date(v.profile.date).toLocaleDateString("fr-FR")} : bruit de ton micro, ton rythme.` : "Une minute : le bruit autour de toi et ton rythme (Al-Fatiha, Al-Kawthar).";
  $("calibBtn").textContent = v ? "Refaire" : "Étalonner";
  $("calibCard").classList.toggle("done", !!v);
  const sv = String(st.strict || "auto");
  document.querySelectorAll("#strictSeg button").forEach(b => b.classList.toggle("on", b.dataset.v === sv));
  const lv = strictLevel();
  $("strictNote").textContent = sv === "auto"
    ? `Automatique : ${LEVEL_NAME[lv]} en ce moment. Elle passe à « très exigeante » quand tes 20 à 40 derniers versets sont presque tous justes.`
    : lv === 1 ? "Normale : seulement les erreurs nettes. Bien pour débuter." : lv === 2 ? "Exigeante : les écarts plus fins aussi (voyelles, lettres proches, durées), surtout là où le récitateur est très net." : "Très exigeante : le moindre écart par rapport au récitateur est relevé. Pour peaufiner ce que tu connais déjà bien.";
}
document.querySelectorAll("#strictSeg button").forEach(b => b.addEventListener("click", () => { saveSettings({ strict: b.dataset.v }); sendLevel(); renderReglages(); }));

/* ---------- Arabe : méthode de Médine (la conversation et les exercices s'ouvrent dans parler-arabe.html) ---------- */
const AR_LS = "rihal_parler_arabe_v1", TOMES = { 1: 23, 2: 31, 3: 34 };
const arGet = () => { try { const o = JSON.parse(localStorage.getItem(AR_LS)) || {}; o.tome = o.tome || 1; o.lessons = o.lessons || { 1: o.lesson || 1, 2: 1, 3: 1 }; return o; } catch (_) { return { tome: 1, lessons: { 1: 1, 2: 1, 3: 1 } }; } };
const arSet = o => { try { o.lesson = o.lessons[o.tome]; localStorage.setItem(AR_LS, JSON.stringify(o)); } catch (_) {} };
const AR_ACTS = [
  ["conv", "Conversation", "Discute à l'oral avec un professeur IA, au niveau de tes leçons.", "#0a84ff", "M21 6h-2v9H6v2c0 .55.45 1 1 1h11l4 4V7c0-.55-.45-1-1-1Zm-4 6V3c0-.55-.45-1-1-1H3c-.55 0-1 .45-1 1v14l4-4h10c.55 0 1-.45 1-1Z"],
  ["cours", "Cours de la leçon", "La règle de la leçon expliquée simplement, avec des exemples, puis une petite question.", "#34c759", "M12 3 1 9l11 6 9-4.91V17h2V9L12 3Zm-6.82 9.18v4L12 20l6.82-3.82v-4L12 16l-6.82-3.82Z"],
  ["vocab", "Vocabulaire", "Les mots de tes leçons en questions-réponses, à l'oral ou à l'écrit.", "#ff9500", "M12.87 15.07 10.33 12.56l.03-.03A17.5 17.5 0 0 0 14.07 6H17V4h-7V2H8v2H1v2h11.17C11.5 7.92 10.44 9.75 9 11.35 8.07 10.32 7.3 9.19 6.69 8h-2c.73 1.63 1.73 3.17 2.98 4.56l-5.09 5.02L4 19l5-5 3.11 3.11.76-2.04ZM18.5 10h-2L12 22h2l1.12-3h4.75L21 22h2l-4.5-12Zm-2.62 7 1.62-4.33L19.12 17h-3.24Z"],
  ["exos", "Exercices", "Transforme, complète, traduis : corrigé à chaque réponse.", "#af52de", "M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25ZM20.71 7.04a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83Z"]
];
// (l'onglet lui-même : arabe.js — leçons, fiches, cartes illustrées, assistant)

/* ---------- lecture d'une sourate ---------- */
async function openSurah(id, calib) {
  const keep = !calib && rec && rec.located && rec.located.s === id;
  if (keep) stopListen(); else stopAll();
  $("suggest").hidden = true;
  calibMode = !!calib;
  const sur = calibMode ? [1, 108] : [id];
  const c = calibMode ? { id: 0, n: "Étalonnage de ta voix", a: "" } : (chapters[id - 1] || { id, n: "Sourate " + id, a: "", c: COUNTS[id - 1] });
  $("home").hidden = true; $("surah").hidden = false; $("dock").hidden = false;
  $("sName").textContent = calibMode ? c.n : `${c.id}. ${c.n}`; $("sAr").textContent = c.a || "";
  $("calibBanner").hidden = !calibMode;
  $("pages").textContent = ""; $("pages").appendChild(el("p", "empty", "Chargement du texte…"));
  S = null; prep.clear(); bufs.clear();
  const parts = [];
  for (const sid of sur) { const t = await loadText(sid); if (!t) { $("pages").textContent = ""; $("pages").appendChild(el("p", "empty", "Impossible de charger le texte. Vérifie ta connexion internet.")); return; } parts.push(t); }
  S = { id: calibMode ? 0 : id, sur, c, v: parts.flatMap(t => t.v.map(V => ({ ...V }))), recs: {}, gl: parts[0].gl || "" };
  results = new Array(S.v.length).fill(null); usrBufs = []; for (const k in asrDiag) delete asrDiag[k]; for (const k in live) delete live[k];
  H = !calibMode && pendingH && pendingH.s === id ? pendingH : null; pendingH = null;
  if (H) { H.to = Math.min(H.to, S.v.length - 1); H.t0 = Date.now(); }
  const last = store.get("last", null);
  cur = calibMode ? 0 : H ? (H.step === 2 ? H.link : H.from) : (last && last.s === id ? Math.min(last.v, S.v.length - 1) : 0);
  renderPages();
  markRange(); hifzBar();
  applyTajweed(); repShow();
  updateRecChip();
  selectVerse(cur, !calibMode);
  setStatus(calibMode ? "Étape 1 sur 2 : touche le micro, puis reste silencieux 3 secondes." : H ? (H.step === -1 ? "Lis le sens des versets, puis passe à l'écoute." : H.step === 0 ? "Touche « Écouter »." : "Touche le micro quand tu es prêt.") : asrReady() ? "Touche le micro et récite : Rihal reconnaît le verset tout seul." : "Touche un mot pour choisir le verset de départ, puis le micro.");
  if (keep && rec) beginLocated();
  else if (pendingStart && !calibMode) { pendingStart = false; startRec(); }
  if (pendingL && pendingL.s === id && !calibMode && !H) { const a = pendingL.a; pendingL = null; startLearn(Math.max(0, Math.min(S.v.length - 1, a - 1))); }
  else if (!calibMode && !H) { const lc = (store.get("lv", {}) || {}).cur; if (lc && !lc.off && lc.s === id) startLearn(Math.max(0, Math.min(S.v.length - 1, lc.a - 1))); } // appli quittée en plein apprentissage : on reprend
  $("learnBtn").classList.toggle("on", !!(H && H.mode === "verset")); $("learnBtn").disabled = calibMode || !!(H && H.mode !== "verset");
}
function updateRecChip() { $("recLbl").textContent = recInfo(settings().rec).short; }

function renderPages() {
  const box = $("pages"); box.textContent = "";
  wordEls = S.v.map(v => new Array(v.w.length)); veEls = new Array(S.v.length);
  const hasLines = S.v.every(V => V.w.every(w => w[2] != null));
  const pages = new Map();
  const put = (p, l, node) => { if (!pages.has(p)) pages.set(p, new Map()); const P = pages.get(p); if (!P.has(l)) P.set(l, []); P.get(l).push(node); };
  S.v.forEach((V, vi) => {
    V.w.forEach(([txt, p, l], wi) => {
      const w = el("span", "w"); w.dataset.v = vi; w.dataset.w = wi;
      w.appendChild(el("span", "t", disp(txt)));
      wordEls[vi][wi] = w; put(p, hasLines ? l : 0, w);
    });
    const ve = el("span", "ve", V.e ? disp(V.e[0]) : String(vi + 1)); ve.dataset.v = vi;
    veEls[vi] = ve;
    const last = V.w[V.w.length - 1];
    const [p, l] = V.e ? [V.e[1], V.e[2]] : [last[1], last[2]];
    put(p, hasLines ? l : 0, ve);
  });
  let first = true;
  for (const [p, lines] of [...pages.entries()].sort((a, b) => a[0] - b[0])) {
    const pg = el("section", "page");
    const firstK = [...lines.values()][0][0];
    const fv = firstK && firstK.dataset ? S.v[+firstK.dataset.v] : null;
    if (fv && fv.n === 1 && !["001", "009"].includes(fv.k.slice(0, 3)) && +firstK.dataset.w === 0) pg.appendChild(el("div", "basmala", "بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ"));
    first = false;
    const keys = [...lines.keys()].sort((a, b) => a - b);
    keys.forEach((l, i) => {
      const ln = el("div", "line" + (hasLines ? "" : " flow"));
      const nodes = lines.get(l);
      if (hasLines && (nodes.length < 5 || (i === keys.length - 1 && nodes.length < 8))) ln.classList.add("short");
      nodes.forEach((n, k) => { ln.appendChild(n); if (k < nodes.length - 1) ln.appendChild(document.createTextNode(" ")); });
      pg.appendChild(ln);
    });
    pg.appendChild(el("div", "page-no", `— page ${p} —`));
    box.appendChild(pg);
  }
  updateProg();
}

function selectVerse(vi, scroll) {
  if (!S) return;
  wordEls.forEach(ws => ws.forEach(w => w.classList.remove("cv")));
  cur = Math.max(0, Math.min(S.v.length - 1, vi));
  wordEls[cur].forEach(w => w.classList.add("cv"));
  if (!calibMode && !H) store.set("last", { s: S.id, v: cur });
  if (scroll) wordEls[cur][0].scrollIntoView({ block: "center", behavior: "smooth" });
  updateProg();
  prepAround(cur);
}

function updateProg() {
  if (!S) return;
  const n = results.filter(r => r && !r.stub).length;
  $("sProg").textContent = n ? `${n}/${S.v.length} récités` : `verset ${cur + 1}/${S.v.length}`;
}
function setStatus(t, kind) { const s = $("status"); s.textContent = ""; rich(s, t); s.className = "status-line" + (kind ? " k-" + kind : ""); }

/* ---------- lumière fluide : la cible vient du worker, l'affichage la rejoint à chaque image ---------- */
const lit = { tv: -1, tw: -1, tf: 0, tl: -1, tlf: 0, dv: -1, dw: -1, da: 0, db: 0, raf: 0 };
function setTarget(vi, wi, f, l, lf) {
  if (vi === lit.tv && wi < lit.tw) return; // jamais en arrière dans un verset
  lit.tv = vi; lit.tw = wi; lit.tf = f; lit.tl = l == null ? -1 : l; lit.tlf = lf || 0;
  if (!lit.raf) lit.raf = requestAnimationFrame(frameLight);
}
// une « lettre » = la lettre de base et ses signes (voyelles, sukun, chadda, madda…), comme dans le moteur
const isMk = ch => { const x = ch.charCodeAt(0); return (x >= 0x64B && x <= 0x65F) || x === 0x670 || (x >= 0x6D6 && x <= 0x6ED) || (x >= 0x8F0 && x <= 0x8FF); };
function clusters(s) { const out = []; for (let i = 0; i < s.length; i++) { if (isMk(s[i]) && out.length) out[out.length - 1][1] = i + 1; else out.push([i, i + 1]); } return out; }
// position de chaque lettre à l'écran, en fraction de la largeur du mot depuis la droite (le texte reste d'un seul tenant : les liaisons arabes sont intactes)
function glyphs(w) {
  const t = w.firstChild; if (!t || !t.firstChild) return null;
  const R = t.getBoundingClientRect(); if (!R.width) return null;
  if (w._g && Math.abs(w._gw - R.width) < 0.5) return w._g;
  // le mot peut être découpé en morceaux (tajwid en couleurs) : on repère chaque caractère dans son morceau
  const pos = [], tw = document.createTreeWalker(t, NodeFilter.SHOW_TEXT); let s = "";
  for (let n = tw.nextNode(); n; n = tw.nextNode()) { for (let i = 0; i < n.data.length; i++) pos.push([n, i]); s += n.data; }
  const rg = document.createRange(), out = [];
  const cl = (x) => Math.max(0, Math.min(1, x));
  for (const [a, b] of clusters(s)) {
    rg.setStart(pos[a][0], pos[a][1]); const e = pos[b - 1]; rg.setEnd(e[0], e[1] + 1);
    const r = rg.getBoundingClientRect();
    let x0 = r.width ? cl((R.right - r.right) / R.width) : null, x1 = r.width ? cl((R.right - r.left) / R.width) : null;
    out.push([x0, x1]);
  }
  for (let k = 0; k < out.length; k++) {
    const p = k ? out[k - 1] : [0, 0];
    if (out[k][0] == null) out[k] = [p[1], p[1]];
    out[k][0] = Math.max(out[k][0], p[0]); out[k][1] = Math.max(out[k][1], out[k][0] + 0.01);
  }
  if (out.length) out[out.length - 1][1] = 1;
  w._g = out; w._gw = R.width;
  return out;
}
function letterIn(lt, w, f) {
  const B = lt && lt[w]; if (!B || B.length < 2) return { l: -1, lf: 0 };
  let k = 0; while (k < B.length - 2 && f >= B[k + 1]) k++;
  return { l: k, lf: Math.max(0, Math.min(1, (f - B[k]) / Math.max(1, B[k + 1] - B[k]))) };
}
const ltMap = new Map();
const unlight = w => { w.classList.remove("on"); w.style.removeProperty("--a"); w.style.removeProperty("--b"); };
function frameLight() {
  lit.raf = 0;
  if (lit.tv < 0) return;
  const ws = wordEls[lit.tv]; if (!ws) return;
  if (lit.dv !== lit.tv || lit.dw !== lit.tw) {
    if (lit.dv >= 0 && lit.dv !== lit.tv) (wordEls[lit.dv] || []).forEach(unlight);
    for (let k = 0; k < ws.length; k++) { ws[k].classList.toggle("done", k < lit.tw); if (k === lit.tw) ws[k].classList.add("on"); else unlight(ws[k]); }
    lit.dv = lit.tv; lit.dw = lit.tw; lit.da = 0; lit.db = 0;
    const w = ws[lit.dw], r = w && w.getBoundingClientRect();
    if (r && (r.top < 70 || r.bottom > innerHeight - 200)) w.scrollIntoView({ block: "center", behavior: "smooth" });
  }
  const w = ws[lit.dw]; if (!w) return;
  // a = partie déjà prononcée, b = fin de la lettre en cours (qui brille)
  let A, B;
  const g = lit.tl >= 0 ? glyphs(w) : null;
  if (g && g[lit.tl]) { const [x0, x1] = g[lit.tl]; A = x0 + (x1 - x0) * lit.tlf; B = x1; }
  else { A = lit.tf; B = Math.min(1, lit.tf + 0.15); }
  lit.da += (A - lit.da) * 0.35; lit.db += (B - lit.db) * 0.35;
  w.style.setProperty("--a", (lit.da * 100).toFixed(1) + "%");
  w.style.setProperty("--b", (Math.max(lit.da, lit.db) * 100).toFixed(1) + "%");
  if (Math.abs(A - lit.da) > 0.003 || Math.abs(B - lit.db) > 0.003) lit.raf = requestAnimationFrame(frameLight);
}
// il a repris plus haut dans le verset : la lumière revient avec lui
function rewind(vi, wi) {
  (wordEls[vi] || []).forEach((w, k) => { if (k >= wi) { unlight(w); w.classList.remove("done"); } });
  if (lit.tv === vi) { lit.tw = -1; lit.dw = -1; lit.da = 0; lit.db = 0; }
}
function finishLight(vi) { (wordEls[vi] || []).forEach(w => { unlight(w); w.classList.add("done"); }); if (lit.tv === vi) { lit.tv = -1; lit.dv = -1; } }
function clearLight(keepTarget) {
  wordEls.forEach(ws => ws.forEach(w => { unlight(w); w.classList.remove("done"); }));
  lit.dv = -1; lit.dw = -1; lit.da = 0; lit.db = 0;
  if (!keepTarget) { lit.tv = -1; lit.tw = -1; }
}

/* ---------- pendant que tu récites, la lumière suit la reconnaissance vocale ----------
   Elle sait ce que tu as dit (avec ~0,5 s de retard) : entre deux nouvelles, la lumière avance au rythme de ta voix, au plus
   d'un mot, et s'arrête quand tu te tais. Plus de lumière qui s'égare quand ta voix ne ressemble pas à celle du récitateur. */
const AL = { on: false, vi: -1, w: -1, cf: 0, t: 0, rate: 1.6, back: 0, raf: 0, voiceAt: 0, floor: null };
function asrLight(vi, w, cf) {
  if (!rec || calibMode || !S || !S.v[vi]) return;
  const now = performance.now(), p1 = w + (cf || 0);
  if (vi === AL.vi && AL.on) {
    const p0 = AL.w + AL.cf;
    if (p1 < p0 - 1.2) { // il a repris plus haut dans le verset (si ça se confirme)
      if (++AL.back < 2) return;
      rewind(vi, w);
    } else if (p1 < p0) return; // petite hésitation du suivi : on ne recule pas
    else { const dt = (now - AL.t) / 1000; if (dt > 0.12 && p1 - p0 < 4) AL.rate = 0.75 * AL.rate + 0.25 * Math.max(0.5, Math.min(4, (p1 - p0) / dt)); }
  } else if (AL.on && AL.vi >= 0 && AL.vi !== vi) finishLight(AL.vi);
  AL.back = 0; AL.on = true; AL.vi = vi; AL.w = w; AL.cf = cf || 0; AL.t = now;
  if (!AL.raf) AL.raf = requestAnimationFrame(asrTick);
}
function asrTick() {
  AL.raf = 0;
  if (!rec || !AL.on || AL.vi < 0 || !S || !S.v[AL.vi]) return;
  const now = performance.now(), n = S.v[AL.vi].w.length;
  const voiced = now - AL.voiceAt < 400, dt = Math.min(1.2, (now - AL.t) / 1000);
  let p = AL.w + AL.cf + (voiced ? dt * AL.rate : 0);
  p = Math.min(p, AL.w + AL.cf + 1, n - 0.001);
  const wi = Math.floor(p);
  setTarget(AL.vi, wi, p - wi, -1, 0);
  AL.raf = requestAnimationFrame(asrTick);
}
function asrLightOff() { AL.on = false; AL.vi = -1; if (AL.raf) cancelAnimationFrame(AL.raf); AL.raf = 0; }

/* ---------- écoute d'al-Husary avec la lumière ---------- */
// o.rec : récitateur (sinon celui des réglages) ; o.to : dernier verset. Renvoie true si l'écoute est allée au bout.
async function playFrom(vi, o = {}) {
  stopAll();
  const c = audioCtx(); if (c.resume) c.resume();
  listen = { stop: false };
  setListenUi(true);
  const L = listen, rid = o.rec || settings().rec;
  const endV = o.to != null ? o.to : H ? H.to : S.v.length - 1;
  for (let v = vi; v <= endV && !L.stop; v++) {
    selectVerse(v, false);
    setStatus(`${recInfo(rid).short} · verset ${S.v[v].n}`);
    const p = await prepVerse(v, rid);
    if (L.stop) break;
    if (!p) { setStatus("Impossible de charger l'audio du récitateur. Vérifie ta connexion internet."); break; }
    const src = c.createBufferSource(); src.buffer = p.buf; src.connect(c.destination);
    const t0 = c.currentTime + 0.05; src.start(t0); playing = src;
    const total = p.buf.duration * 100;
    await new Promise(res => {
      src.onended = res;
      const tick = () => {
        if (L.stop) return res();
        const f = (c.currentTime - t0) * 100;
        if (f >= 0) { const wp = wordAtT(p.wt, f, total); if (wp.w >= 0) { const lt = letterIn(ltMap.get(keyOf(v, rid)), wp.w, f); setTarget(v, wp.w, wp.f, lt.l, lt.lf); } }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    finishLight(v);
  }
  if (listen === L) {
    listen = null; setListenUi(false); clearLight();
    if (H && H.mode === "verset") { H.listens = (H.listens || 0) + 1; if (!H.auto) setStatus("À toi : touche le micro et récite le verset."); }
    else if (H && H.step === 0) { H.listens++; hifzBar(); setStatus(H.listens >= 3 ? "Bien écouté ✓. Passe à « Répéter » quand tu veux." : `Écoute ${H.listens}/3 terminée. Encore une fois ?`, "ok"); }
    else setStatus("Touche le micro pour réciter.");
    return true;
  }
  return false;
}
function setListenUi(on) {
  $("listenIco").setAttribute("d", on ? "M7 5h4v14H7zm6 0h4v14h-4z" : "M8 5v14l11-7z");
  $("listenLbl").textContent = on ? "Pause" : "Écouter";
}
function stopListen() { if (listen) { listen.stop = true; listen = null; } if (playing) { try { playing.stop(); } catch (_) {} playing = null; } setListenUi(false); }

/* ---------- récitation : micro -> worker ---------- */
const CAPTURE = `class C extends AudioWorkletProcessor{constructor(){super();this.out=null;this.b=new Float32Array(1024);this.n=0;this.port.onmessage=e=>{if(e.data&&e.data.port)this.out=e.data.port};}
process(inp){const ch=inp[0]&&inp[0][0];if(ch){for(let i=0;i<ch.length;i++){this.b[this.n++]=ch[i];if(this.n===1024){const o=this.out||this.port;o.postMessage(this.b,[this.b.buffer]);this.b=new Float32Array(1024);this.n=0;}}}return true;}}
registerProcessor('miroir-capture',C);`;
let workletReady = null;

// ouvre le micro ; renvoie de quoi le brancher au worker
async function openMic(say) {
  const c = audioCtx(); if (c.resume) c.resume();
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { say("Ce navigateur ne donne pas accès au micro."); return null; }
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } }); }
  catch (e) { say("Le micro est refusé. Autorise-le pour ce site dans les réglages du navigateur."); return null; }
  const src = c.createMediaStreamSource(stream);
  const mute = c.createGain(); mute.gain.value = 0; mute.connect(c.destination);
  let node = null, port = null;
  try {
    if (c.audioWorklet && window.AudioWorkletNode) {
      workletReady = workletReady || c.audioWorklet.addModule(URL.createObjectURL(new Blob([CAPTURE], { type: "application/javascript" })));
      await workletReady;
      node = new AudioWorkletNode(c, "miroir-capture", { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1 });
      const ch = new MessageChannel();
      node.port.postMessage({ port: ch.port1 }, [ch.port1]);
      port = ch.port2;
    }
  } catch (e) { node = null; port = null; }
  if (!node) {
    node = c.createScriptProcessor(2048, 1, 1);
    node.onaudioprocess = ev => { if (!rec) return; const d = new Float32Array(ev.inputBuffer.getChannelData(0)); worker.postMessage({ t: "audio", data: d }, [d.buffer]); };
  }
  src.connect(node); node.connect(mute);
  return { stream, src, node, mute, port, rate: c.sampleRate };
}
function closeMic(cap) { try { cap.src.disconnect(); cap.node.disconnect(); cap.mute.disconnect(); } catch (_) {} cap.stream.getTracks().forEach(t => t.stop()); }
function sendToWorker(cap, msg) {
  if (cap.port && !cap.portSent) { msg.port = cap.port; cap.portSent = true; worker.postMessage(msg, [cap.port]); }
  else worker.postMessage(msg);
}
function micOn() { $("mic").classList.add("rec"); $("micIco").hidden = true; $("stopIco").hidden = false; }

async function startRec() {
  stopListen();
  if (!S) return;
  const btn = $("mic");
  btn.classList.add("busy"); setStatus("Préparation…");
  const cap = await openMic(setStatus);
  btn.classList.remove("busy");
  if (!cap) return;
  if (!S || rec) { closeMic(cap); return; }
  // reconnaissance vocale prête : on écoute d'abord, elle trouve le passage, puis la lumière te suit
  if (asrReady() && !calibMode && !H) { beginScan(cap, true); return; }
  if (H && !inRange(cur)) cur = H.step === 2 ? H.link : H.from;
  startSession(cap, { i: cur });
}

function startSession(cap, o) {
  if (H) resetRange();
  asrLightOff(); AL.floor = null; sendLevel();
  if (!S.t0) S.t0 = Date.now();
  rec = cap; rec.vi = o.i; rec.scanning = false; rec.busy = false;
  cur = o.i;
  clearLight();
  const voice = calibMode ? null : store.get("voice", null);
  const st = settings();
  prepAround(o.i);
  const others = st.multi && !calibMode ? RECITERS.filter(r => r.id !== st.rec && r.id !== 12).map(r => r.id) : [];
  const lim = H ? H.to + 1 : S.v.length;
  const msg = { t: "start", wc: S.v.slice(0, lim).map(V => V.w.length), keys: S.v.slice(0, lim).map((_, i) => keyOf(i, st.rec)), extra: S.v.slice(0, lim).map((_, i) => others.map(r => keyOf(i, r))), i: o.i, rate: cap.rate, profile: voice && voice.profile, bias: voice && voice.bias, calib: calibMode, strictMadd: !!(H && H.mode === "verset"), locate: !calibMode && !o.fromScan && !asrReady(), asr: asrReady() && !calibMode, dbg: !!window.__RIHAL_ORT_URL, tune: window.__RIHAL_TUNE || null };
  if (o.fromScan) msg.fromScan = o.fromScan; // (suite de l'écoute : même récitation pour la reconnaissance)
  else recGen++;
  msg.gen = recGen;
  if (msg.asr) recoHint(S.id, o.i);
  sendToWorker(cap, msg);
  micOn();
  $("restart").disabled = false;
}

// écoute sans savoir encore où il récite : les extraits partent à la reconnaissance vocale
function beginScan(cap, inSurah) {
  rec = cap; Object.assign(rec, { scanning: true, inSurah, vi: cur });
  recoHint(inSurah && S ? S.id : 0, cur);
  const voice = store.get("voice", null);
  recGen++;
  sendToWorker(cap, { t: "scan", rate: cap.rate, floor: voice && voice.profile ? voice.profile.floor : null, gen: recGen });
  micOn();
  scanSay(inSurah ? "Récite : je reconnais où tu en es…" : "Je t'écoute… récite quelques mots.");
}
function scanSay(t, kind) { const a = $("autoStatus"); if (rec && !rec.inSurah && a) a.textContent = t; else setStatus(t, kind); }

// la reconnaissance vocale a trouvé où il récite
function onLocated(m) {
  if (rec.scanning) {
    rec.scanning = false;
    rec.located = { s: m.s, v: m.a, w: m.w, aw: m.aw, at: Math.max(0, m.g0 - Math.round(0.25 * SR)) };
    if (S && S.id === m.s && !calibMode) beginLocated();
    else { scanSay(`Trouvé : ${surName(m.s)}, verset ${m.a}.`, "ok"); closeSheet(); location.hash = "s" + m.s; }
    return;
  }
  if (S && S.id && m.s !== S.id && !H && !calibMode) suggestSurah(m.s, m.a);
}
// pendant l'écoute : s'il n'est toujours pas reconnu après un moment
function onScanVoiced(sec) {
  if (!rec || !rec.scanning) return;
  if (rec.inSurah && S && sec >= 14) { setStatus("Passage pas encore reconnu : je pars du verset choisi, et je me recalerai dès que je te reconnais."); startSession(rec, { i: cur, fromScan: { w: 0, at: 0 } }); return; }
  if (!rec.inSurah && sec >= 24) { scanFail("Je n'ai pas reconnu le passage."); return; }
  if (sec === 7) scanSay("Continue, j'écoute encore un peu…");
  else if (sec === 15) scanSay("Encore quelques mots…");
}
async function beginLocated() {
  const L = rec && rec.located; if (!S || !L) return;
  const vi = Math.max(0, Math.min(S.v.length - 1, L.v - 1));
  const shown = S.v[vi].w.map(x => x[0]);
  const w = L.w > 0 && L.aw && L.aw.length ? RihalSearch.mapWord(L.aw, shown, L.w) : 0;
  rec.located = null; rec.vi = vi;
  selectVerse(vi, true);
  setStatus(`Trouvé : ${S.c.n}, verset ${S.v[vi].n}. Je te suis…`, "ok");
  const st = settings(), others = st.multi ? RECITERS.filter(r => r.id !== st.rec && r.id !== 12).map(r => prepVerse(vi, r.id)) : [];
  await Promise.race([Promise.all([prepVerse(vi), prepVerse(vi + 1), ...others]), new Promise(r => setTimeout(r, 9000))]);
  if (!rec || !S) return;
  startSession(rec, { i: vi, fromScan: { w, at: L.at } });
}
function scanFail(msg) {
  const fromHome = rec && !rec.inSurah;
  stopRec();
  if (!fromHome) { setStatus(msg); return; }
  const body = openSheet("Passage non reconnu");
  body.appendChild(el("p", "fix", msg + " Récite un peu plus fort ou plus près de la tablette, ou choisis la sourate dans la liste."));
  const again = el("button", "btn primary", "Réessayer"); again.onclick = () => { closeSheet(); startAuto(); }; body.appendChild(again);
}
// pendant la récitation : la reconnaissance dit où il en est (avec ~0,7 s de retard) ; le suivi s'y recale si besoin
const wmaps = new Map();
function wordMap(s, a) {
  const k = s + ":" + a; if (wmaps.has(k)) return wmaps.get(k);
  const aw = awCache.get(k), V = S && S.id === s ? S.v[a - 1] : null;
  if (!aw || !aw.length || !V) return null;
  const mp = RihalSearch.mapWord(aw, V.w.map(x => x[0]), "all");
  wmaps.set(k, mp); return mp;
}
// texte d'un verset, mot par mot, sans les voyelles : pour reconnaître les versets (ou débuts de versets) identiques
const vnorm = vi => { const V = S.v[vi]; if (!V._n) V._n = V.w.map(x => RihalSearch.norm(x[0]).join("")); return V._n; };
function sameUpTo(a, b, w) {
  if (a === b) return true;
  const A = vnorm(a), B = vnorm(b); if (w >= A.length || w >= B.length) return false;
  for (let k = 0; k <= w; k++) if (A[k] !== B[k]) return false;
  return true;
}
function onRecoPos(m) {
  if (rec.scanning || rec.located || !S || !S.id || calibMode || m.lost) return;
  if (m.s !== S.id) {
    // une autre sourate ? Les passages qui se ressemblent d'une sourate à l'autre trompent souvent un instant :
    // on ne le propose que si ça dure (au moins 4 positions sur 2,5 s, au-delà du 2e mot)
    const o = rec.other;
    if (!o || o.s !== m.s || Math.abs(o.a - m.a) > 1) rec.other = { s: m.s, a: m.a, n: 1, t: Date.now() };
    else { o.n++; o.a = m.a; if (!H && o.n >= 4 && Date.now() - o.t > 2500 && m.w >= 2) suggestSurah(m.s, m.a); }
    return;
  }
  rec.other = null;
  $("suggest").hidden = true;
  let vi = m.a - 1; if (vi < 0 || vi >= S.v.length) return;
  const mp = wordMap(m.s, m.a);
  let w = mp ? mp[Math.min(m.w, mp.length - 1)] : Math.min(m.w, S.v[vi].w.length - 1);
  // versets qui se répètent (ar-Rahmân, al-Mursalât…) ou qui commencent pareil : si ce qui a été entendu existe aussi
  // au verset en cours ou au suivant, c'est là qu'il est (on ne saute pas 20 versets plus loin pour un texte identique)
  const at = rec.vi != null ? rec.vi : cur;
  if (vi !== at && vi !== at + 1) {
    for (const c of [at + 1, at]) if (c >= 0 && c < S.v.length && w < S.v[c].w.length && sameUpTo(c, vi, w)) {
      if (AS.w && sameUpTo(c, vi, Math.min(S.v[c].w.length, S.v[vi].w.length) - 1)) AS.w.postMessage({ t: "relock", s: S.id, a: c + 1, w: m.w });
      vi = c; break;
    }
  }
  if (H && !inRange(vi)) return;
  asrLight(vi, w, m.cf);
  prepVerse(vi).then(() => { if (rec && !rec.scanning && S && S.id === m.s) worker.postMessage({ t: "asrPos", i: vi, w, cf: m.cf, end: m.g, ga: m.ga }); });
}
function suggestSurah(s, a) {
  const b = $("suggest");
  b.textContent = rec && rec.slipAt && Date.now() - rec.slipAt < 20000 ? `Tu es parti sur ${surName(s)}, verset ${a}, qui ressemble. Y aller quand même ?` : `Tu récites ${surName(s)}, verset ${a} ? Y aller`;
  b.hidden = false;
  b.onclick = () => { b.hidden = true; stopRec(); store.set("last", { s, v: a - 1 }); pendingStart = true; location.hash = "s" + s; };
}

// depuis l'accueil : appuyer, réciter, Rihal trouve la sourate et le verset
async function startAuto() {
  if (rec) { stopRec(); return; }
  if (!asrReady()) { openAsrSheet(); return; }
  const body = openSheet("Réciter");
  const live = el("div", "auto-live"); live.innerHTML = '<span class="auto-ring"><svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 14.5a3.5 3.5 0 0 0 3.5-3.5V5.5a3.5 3.5 0 1 0-7 0V11a3.5 3.5 0 0 0 3.5 3.5Zm6-3.5a1 1 0 1 0-2 0 4 4 0 0 1-8 0 1 1 0 1 0-2 0 6 6 0 0 0 5 5.91V19H8.5a1 1 0 1 0 0 2h7a1 1 0 1 0 0-2H13v-2.09A6 6 0 0 0 18 11Z"/></svg></span>';
  body.appendChild(live);
  const p = el("p", "auto-status", "Préparation du micro…"); p.id = "autoStatus"; body.appendChild(p);
  body.appendChild(el("p", "h-note", "Récite normalement, à partir de n'importe quel verset. Dès que Rihal reconnaît le passage, la page s'ouvre et la lumière te suit."));
  const stop = el("button", "btn", "Arrêter"); stop.onclick = () => { stopRec(); closeSheet(); }; body.appendChild(stop);
  const cap = await openMic(t => { const a = $("autoStatus"); if (a) a.textContent = t; });
  if (!cap) return;
  if ($("sheet").hidden || rec) { closeMic(cap); return; }
  beginScan(cap, false);
}
function meter(db) {
  // voix ou silence (pour la lumière) : au-dessus du bruit de fond habituel
  AL.floor = AL.floor == null ? db : db < AL.floor ? db : AL.floor + 0.03;
  if (db > Math.max(AL.floor + 12, -56)) AL.voiceAt = performance.now();
  const v = Math.max(0, Math.min(1, (db + 62) / 42)).toFixed(2);
  $("mic").style.setProperty("--lvl", v);
  const r = document.querySelector(".auto-ring"); if (r) r.style.setProperty("--lvl", v);
}

function stopRec(fromWorker) {
  if (!rec) return;
  const r = rec; rec = null; asrLightOff();
  closeMic(r);
  if (!fromWorker) worker.postMessage({ t: "stop" });
  $("mic").classList.remove("rec"); $("micIco").hidden = false; $("stopIco").hidden = true; $("mic").style.removeProperty("--lvl");
  if (r.scanning && !r.inSurah) { const a = $("autoStatus"); if (a) closeSheet(); }
  $("restart").disabled = true;
  veEls.forEach(v => v && v.classList.remove("st-run"));
  if (!calibMode && !H) setStatus("Arrêté. Touche « Bilan » pour voir tes corrections.");
}
function stopAll() { stopListen(); if (rec) stopRec(); }

worker.onmessage = e => {
  const m = e.data;
  if (m.t === "lvl") { if (rec) meter(m.db); return; }
  if (m.t === "voiced") { onScanVoiced(m.s); return; }
  if (m.t === "prepped" && m.lt) ltMap.set(m.key, m.lt);
  if (!S) return;
  switch (m.t) {
    case "verse": {
      if (!rec) return;
      restoreStash(m.i);
      rec.vi = m.i;
      selectVerse(m.i, true);
      veEls.forEach(v => v && v.classList.remove("st-run"));
      if (veEls[m.i]) veEls[m.i].classList.add("st-run");
      prepAround(m.i);
      if (!(calibMode && !rec.calibGo)) setStatus(m.ready ? `Verset ${S.v[m.i].n} : récite…` : "Préparation du verset…");
      break;
    }
    case "prepped":
      if (rec && keyOf(rec.vi) === m.key && !(calibMode && !rec.calibGo)) setStatus(`Verset ${S.v[rec.vi].n} : récite…`);
      break;
    case "calibSilence":
      setStatus(`Étape 1 sur 2 : reste silencieux… ${m.left}`);
      break;
    case "calibGo":
      if (rec) rec.calibGo = true;
      setStatus(m.noise && m.noise.floor > -42 ? "Étape 2 sur 2 : récite Al-Fatiha puis Al-Kawthar. (Il y a un peu de bruit autour de toi.)" : "Étape 2 sur 2 : récite Al-Fatiha puis Al-Kawthar, calmement.", "ok");
      break;
    case "goto":
      clearLight(); restoreStash(m.i);
      if (rec) rec.vi = m.i;
      if (m.asr) { selectVerse(m.i, true); setStatus(m.rep ? `Tu répètes le verset ${S.v[m.i].n} : je te suis.` : `Tu récites le verset ${S.v[m.i].n} : je te suis.`, "ok"); }
      else setStatus(m.w ? `Reprise au mot touché, verset ${S.v[m.i].n}.` : `On reprend le verset ${S.v[m.i].n} depuis le début.`, "ok");
      break;
    case "skipped":
      if (rec) rec.vi = m.to;
      // (avec la reconnaissance vocale, c'est elle qui juge les versets sautés : elle sait ce qui a été dit)
      if (!calibMode && !asrReady()) markSkipped(m.from, m.to - 1); else setStatus(`Tu es passé au verset ${S.v[m.to].n} : je te suis.`, "ok");
      break;
    case "caught":
      setStatus(`Verset ${S.v[m.i].n} : je te suis.`, "ok");
      break;
    case "relock":
      if (m.asr) { if (m.next && S.v[m.i]) setStatus(`Verset ${S.v[m.i].n} : je te suis.`, "ok"); break; }
      if (S.v[m.i]) setStatus(m.next ? `Recalé : tu es au verset ${S.v[m.i].n}.` : m.back ? `Recalé : tu as repris plus haut dans le verset ${S.v[m.i].n}.` : m.asr ? "Recalé grâce à la reconnaissance de ta voix." : "Recalé sur ta voix.", "ok");
      break;
    case "pos":
      if (AL.on && asrReady() && !calibMode) break; // la reconnaissance mène la lumière
      if (rec && m.i === rec.vi && m.w >= 0) { if (m.back) rewind(m.i, m.w); setTarget(m.i, m.w, m.f, m.l, m.lf); }
      break;
    case "madd": {
      if (!rec || calibMode || (m.kind !== "court" && m.kind !== "long")) return;
      // avec la reconnaissance vocale, le verdict arrive à la fin du verset, mesuré sur ta voix : pas de marque provisoire
      // (c'était la source des couleurs qui apparaissaient puis disparaissaient)
      if (asrReady()) return;
      if (!((m.kind === "court" && m.ratio < 0.45) || (m.kind === "long" && m.ratio > 2.2))) return;
      liveMark(m);
      const strong = (m.kind === "court" && m.ratio < 0.45) || (m.kind === "long" && m.ratio > 2.2);
      if (!strong || m.i !== rec.vi) return;
      const it = { type: m.type, kind: m.kind };
      setStatus(`${m.kind === "court" ? "À allonger (+)" : "À raccourcir (−)"} : ${wordText(m.i, m.w)}. ${advice(it)} Touche le mot pour voir.`, m.kind);
      break;
    }
    case "jump":
      setStatus(`Recalé : tu récites le verset ${S.v[m.i].n}.`, "ok");
      break;
    case "verseEnd": {
      if (veEls[m.i]) veEls[m.i].classList.remove("st-run");
      finishLight(m.i);
      if (m.native && m.native.length) {
        const c = audioCtx(), b = c.createBuffer(1, m.native.length, m.rate);
        b.getChannelData(0).set(m.native);
        usrBufs[m.i] = b;
      }
      break;
    }
    case "result": {
      const res = m.res;
      res.refBuf = bufs.get(keyOf(m.i)); res.usrBuf = usrBufs[m.i];
      res.recName = recInfo(settings().rec).short;
      res.base = res.items.map(x => ({ ...x }));
      results[m.i] = res; delete stash[m.i];
      if (asrDiag[m.i]) asrDiag[m.i].words = asrDiag[m.i].words.filter(z => !z.items.some(i => i.kind === "verset-saute")); // il l'a récité
      mergeAsr(m.i);
      noteVerse(m.i);
      repPass(m.i);
      markVerse(m.i);
      updateProg();
      const bad = countBad(res.items);
      if (rec && bad && !calibMode && !(H && H.step === 2)) setStatus(`Verset ${S.v[m.i].n} : ${bad} correction${bad > 1 ? "s" : ""}. Touche son numéro pour voir.`, "court");
      if (!calibMode && !H && results.every(Boolean)) { const d = store.get("done", {}); d[S.id] = 1; store.set("done", d); }
      break;
    }
    // le worker n'a pas (ou plus) la récitation de référence d'un verset à suivre : on la lui renvoie
    // (sans elle, le suivi au son restait bloqué et le verset était « pas entendu » alors qu'il avait été récité)
    case "need": {
      const p = prep.get(m.key); if (p && !p.settled) break; // déjà en route
      const [r, k] = m.key.split("|"), vi = S.v.findIndex(V => V.k === k);
      if (vi >= 0) { prep.delete(m.key); prepVerse(vi, +r); }
      break;
    }
    case "prepFail": prep.delete(m.key); break; // préparation ratée : elle sera refaite au prochain besoin
    case "calib": {
      if (m.ok) {
        store.set("voice", { profile: m.profile, bias: m.bias });
        showCalib(m);
      } else showCalib(m);
      break;
    }
    case "finished":
      if (rec) stopRec(true);
      if (H) setTimeout(hifzFinished, 300);
      else if (!calibMode) { logFree(); setTimeout(() => { if (results.some(Boolean)) openReport(); }, 300); }
      break;
  }
};

/* ---------- corrections ---------- */
const isBad = i => i.kind === "court" || i.kind === "long" || i.kind === "diff";
// (suite d'un écart qui couvre plusieurs mots — fin changée, mots dans le désordre — : marquée, mais comptée une fois)
const isCont = i => !!(i.asr && i.asr.items[0] && i.asr.items[0].cont);
const countBad = items => items.filter(i => isBad(i) && !isCont(i)).length;
// le texte de quran.com écrit le tanwin « ouvert » avec un signe que la police du mushaf ne dessine pas : on prend son équivalent
const disp = t => (t || "").replace(/ٞ/g, "ࣱ");
const wordText = (vi, w) => (S && S.v[vi] && S.v[vi].w[w]) ? disp(S.v[vi].w[w][0]) : "";
// erreur repérée pendant la récitation : marquée tout de suite sur le mot (provisoire, confirmée à la fin du verset)
const live = {};
// verset récité à nouveau : l'ancienne correction est mise de côté (et revient si on l'a quitté par erreur)
const stash = {};
function restoreStash(except) {
  for (const k of Object.keys(stash)) { const vi = +k; if (vi === except) continue; if (!results[vi]) { results[vi] = stash[k]; markVerse(vi); } delete stash[k]; }
}
function clearVerseMarks(vi) {
  if (results[vi]) stash[vi] = results[vi];
  results[vi] = null; delete live[vi];
  (wordEls[vi] || []).forEach(w => { w.classList.remove("k-court", "k-long", "k-diff", "live", ...CAT_CLS); const s = w.querySelector("sup"); if (s) s.remove(); });
  if (veEls[vi]) veEls[vi].classList.remove("st-ok", "st-warn");
}
function liveMark(m) {
  if (results[m.i]) clearVerseMarks(m.i);
  const w = wordEls[m.i] && wordEls[m.i][m.w]; if (!w) return;
  (live[m.i] = live[m.i] || []).push({ w: m.w, kind: m.kind, type: m.type, syl: m.syl, ratio: m.ratio, refS: m.refS, usrS: m.usrS });
  w.classList.remove("k-court", "k-long"); w.classList.add("k-" + m.kind, "live");
}
function markVerse(vi) {
  const res = results[vi]; if (!res) return;
  delete live[vi];
  const had = new Set((wordEls[vi] || []).map((w, k) => /\bk-/.test(w.className) ? k : -1));
  (wordEls[vi] || []).forEach(w => { w.classList.remove("k-court", "k-long", "k-diff", "live", "fresh", ...CAT_CLS); const s = w.querySelector("sup"); if (s) s.remove(); });
  let n = 0;
  res.items.filter(isBad).forEach(it => {
    n++;
    const w = wordEls[vi][it.w]; if (!w) return;
    w.classList.add("k-" + it.kind, "c-" + catOf(it));
    if (rec && !had.has(it.w)) w.classList.add("fresh"); // nouvelle erreur pendant que tu récites : le mot s'allume un instant
  });
  const ve = veEls[vi];
  ve.classList.remove("st-ok", "st-warn"); ve.classList.add(n ? "st-warn" : "st-ok");
  if (rec && !calibMode) liveErrs(vi);
}
// les 4 familles d'erreurs
const CATS = { mem: "Mémorisation", pron: "Prononciation", tj: "Tajwid", waqf: "Arrêts" };
const CAT_CLS = Object.keys(CATS).map(k => "c-" + k);
const TJ_KINDS = new Set(["idgham", "ikhfa", "iqlab", "izhar", "lam", "wasl", "chadda", "allonge"]);
function catOf(it) {
  if (it.asr) {
    const z = it.asr;
    if (isMemoZ(z)) return "mem";
    if (z.items.some(i => i.kind === "arret" || i.kind === "coupure")) return "waqf";
    if (z.items.some(i => TJ_KINDS.has(i.kind) || i.qalqala)) return "tj";
    return "pron";
  }
  return it.kind === "diff" ? "mem" : "tj"; // madds et ghunna : tajwid
}
// pendant la récitation : les erreurs du verset qu'il vient de dire, en clair, au-dessus du micro
function liveErrs(vi) {
  const box = $("liveErrs"), res = results[vi]; if (!box) return;
  const bad = res ? res.items.filter(it => isBad(it) && !isCont(it)) : [];
  if (!bad.length) { if (box.dataset.v === String(vi)) { box.hidden = true; box.textContent = ""; } return; }
  box.textContent = ""; box.dataset.v = vi;
  bad.slice(0, 3).forEach(it => {
    const b = el("button", "lerr c-" + catOf(it)); b.appendChild(el("i"));
    b.appendChild(document.createTextNode(headline(it) + " "));
    const w = el("bdi", null, wordText(vi, it.w)); w.dir = "rtl"; b.appendChild(w);
    b.onclick = () => openWord(vi, it.w); box.appendChild(b);
  });
  if (bad.length > 3) { const m = el("button", "lerr more"); m.appendChild(el("i")); m.appendChild(document.createTextNode(`+${bad.length - 3} · tout voir`)); m.onclick = () => openVerse(vi); box.appendChild(m); }
  box.hidden = false;
}
// les règles, dites simplement
const RULE = {
  tabii: ["Madd naturel", "Voyelle longue (ا، و، ي) sans hamza ni soukoun après : on la tient 2 temps."],
  arid: ["Madd de fin de verset", "Voyelle longue juste avant l'arrêt en fin de verset : 2, 4 ou 6 temps, toujours pareil dans ta récitation."],
  lazim: ["Madd obligatoire", "Voyelle longue suivie d'un soukoun ou d'une chadda dans le même mot : toujours 6 temps."],
  muttasil: ["Madd joint", "Voyelle longue suivie d'une hamza dans le même mot : 4 à 5 temps."],
  munfasil: ["Madd séparé", "Voyelle longue en fin de mot, et hamza au début du mot suivant : 4 à 5 temps."],
  gen: ["Voyelle longue", "Cette voyelle se tient plus longtemps qu'une voyelle courte."],
  extra: ["Voyelle courte", "Ici la voyelle est courte (1 temps) : elle ne s'allonge pas."],
  ghunna: ["Ghunna", "Son nasal (dans le nez) tenu 2 temps : nûn ou mîm avec chadda, ikhfâ', iqlâb, idghâm avec ghunna (par exemple un tanwin suivi de م ou ن). Al-Husary la marque toujours nettement."],
  diff: ["Passage différent", "Ta voix ne correspond pas au texte à cet endroit : un mot sauté, changé, ou une hésitation."],
  asr: ["Prononciation", "La reconnaissance a comparé chaque lettre et chaque voyelle que tu as dites au texte du Coran. Elle ne signale un écart que lorsqu'elle est nettement sûre d'elle."]
};
const rule = it => it.asr ? asrRule(it.asr) : RULE[it.type] || RULE.gen;
function asrRule(z) {
  if (isMemoZ(z)) return ["Mémorisation", "La reconnaissance a suivi ta récitation mot à mot et l'a comparée au texte : mot, passage ou verset oublié, changé, dans le désordre, ou pris d'un verset qui ressemble (mutashâbihât)."];
  if (z.items.some(i => i.kind === "arret" || i.kind === "coupure")) return ["Arrêts (waqf)", "Le silence entre les mots est mesuré sur ta voix, puis jugé avec les signes d'arrêt du mushaf (ۘ arrêt obligatoire, لا arrêt déconseillé) et la nature des mots (on ne s'arrête pas juste après une préposition ou une particule pour reprendre au mot suivant)."];
  if (z.items.some(i => TJ_KINDS.has(i.kind) || i.qalqala)) return ["Tajwid", RULE.asr[1]];
  return RULE.asr;
}
function headline(it) {
  if (it.asr) return asrHead(it.asr);
  if (it.kind === "diff") return "Mot à revoir";
  if (it.type === "extra") return "À raccourcir (voyelle courte)";
  return it.kind === "court" ? "À allonger" : it.kind === "long" ? "À raccourcir" : "Juste";
}
// un seul signe, qui dit quoi faire : + allonger, − raccourcir, ? mot à revoir
const SIGN = { court: "+", long: "−", diff: "?", ok: "✓" };
const tps = n => (n % 1 ? String(n).replace(".", ",") : String(n)) + " temps";
function verdictLine(it) {
  if (it.asr) return asrLine(it.asr);
  if (it.kind === "diff") return "Vérifie qu'aucun mot n'est sauté ou changé, puis réécoute le récitateur sur ce passage.";
  if (it.exp == null) return it.kind === "court" ? "Tiens cette voyelle un peu plus longtemps." : it.kind === "long" ? "Tiens cette voyelle un peu moins longtemps." : "Bien tenu.";
  const want = it.type === "arid" ? (it.voice ? "il en faut au moins 2 (2, 4 ou 6)" : `le récitateur en fait ${it.exp}`) : it.type === "muttasil" || it.type === "munfasil" ? "il en faut 4 à 5" : `il en faut ${it.exp}`;
  if (it.kind === "ok") return `Environ ${tps(it.got)} : c'est juste.`;
  return `Tu l'as tenue environ ${tps(it.got)}, ${want}.`;
}
function advice(it) {
  if (it.asr) return asrAdvice(it.asr);
  if (it.kind === "diff") return "Réécoute ce passage, puis récite-le en suivant le texte des yeux.";
  if (it.type === "extra") return "Cette voyelle doit rester courte : ne la tiens pas.";
  const c = it.kind === "court";
  switch (it.type) {
    case "tabii": return c ? "Allonge : compte 2 temps, comme deux battements réguliers." : "Raccourcis : 2 temps suffisent.";
    case "lazim": return c ? "Tiens-la sur 6 temps : c'est le madd le plus long, il est obligatoire." : "Raccourcis un peu : 6 temps, pas plus.";
    case "muttasil": case "munfasil": return c ? "Tiens-la plus longtemps : 4 à 5 temps." : "Raccourcis : 4 à 5 temps suffisent.";
    case "arid": return c ? "En fin de verset, la voyelle longue se tient au moins 2 temps (al-Husary en fait souvent 4)." : "En fin de verset, le récitateur la tient moins longtemps.";
    case "ghunna": return c ? "Garde le son dans le nez 2 temps avant de passer à la lettre suivante, comme al-Husary. Si c'est un tanwin suivi de م ou ن, ne l'avale pas : il se transforme en ce son nasal tenu." : "Raccourcis le son nasal : 2 temps suffisent.";
    default: return c ? "Allonge cette voyelle, comme le récitateur." : "Raccourcis cette voyelle, comme le récitateur.";
  }
}
// écoute : le mot entier (pas seulement la voyelle), chez le récitateur puis chez toi
function play(buf, s, e) {
  if (!buf) return 0;
  const c = audioCtx(); if (playing) { try { playing.stop(); } catch (_) {} } if (c.resume) c.resume();
  const t0 = Math.max(0, s), t1 = Math.min(buf.duration, e);
  if (t1 - t0 < 0.05) return 0;
  const src = c.createBufferSource(); src.buffer = buf; src.connect(c.destination);
  src.start(0, t0, t1 - t0); playing = src;
  return t1 - t0;
}
const span = (seg, off) => [fsec(seg[0]) + (off || 0) - 0.18, fsec(seg[1]) + (off || 0) + 0.3];
function clipOf(it, res, who) {
  const usr = who === "usr";
  const seg = usr ? (it.usrW || it.usr) : (it.refW || it.ref);
  if (!seg) return null;
  return span(seg, usr ? res.uOff : 0);
}
function playClip(it, res, who) { const c = clipOf(it, res, who); return c ? play(who === "usr" ? res.usrBuf : res.refBuf, c[0], c[1]) : 0; }
function playBoth(it, res) { const d = playClip(it, res, "ref"); setTimeout(() => playClip(it, res, "usr"), (d + 0.45) * 1000); }
// ta voix, gardée par la reconnaissance pour chaque verset analysé : verset -> mot affiché -> { pcm, sr, a, b }
const vclips = new Map();
function keepVoice(vi, audio, W) {
  if (!audio || !audio.pcm || !audio.ws) return;
  const vc = vclips.get(vi) || [];
  audio.ws.forEach((x, mw) => { if (!x) return; const dw = W(mw), o = vc[dw]; vc[dw] = o && o.pcm === audio.pcm ? { ...o, a: Math.min(o.a, x[0]), b: Math.max(o.b, x[1]) } : { pcm: audio.pcm, sr: audio.sr || 16000, a: x[0], b: x[1] }; });
  vclips.delete(vi); vclips.set(vi, vc);
  while (vclips.size > 30) vclips.delete(vclips.keys().next().value);
}
function pcmBuf(pcm, sr, a, b) {
  a = Math.max(0, Math.floor(a)); b = Math.min(pcm.length, Math.ceil(b)); if (b - a < 400) return null;
  const c = audioCtx(), buf = c.createBuffer(1, b - a, sr), d = buf.getChannelData(0);
  for (let i = a; i < b; i++) d[i - a] = pcm[i] / 32768;
  return buf;
}
// mots w0..w1 (affichés) : chez toi
function userSpan(vi, w0, w1) {
  const vc = vclips.get(vi); if (!vc) return null;
  let pcm = null, a = Infinity, b = -Infinity, sr = 16000;
  for (let w = w0; w <= w1; w++) { const x = vc[w]; if (!x) continue; if (pcm && x.pcm !== pcm) continue; pcm = x.pcm; sr = x.sr; a = Math.min(a, x.a); b = Math.max(b, x.b); }
  return pcm ? { pcm, sr, a, b } : null;
}
function playUser(vi, w0, w1) {
  const u = userSpan(vi, w0, w1); if (!u) return 0;
  const buf = pcmBuf(u.pcm, u.sr, u.a - 0.12 * u.sr, u.b + 0.22 * u.sr); return buf ? play(buf, 0, buf.duration) : 0;
}
// … chez le récitateur (minutage mot à mot de quran.com)
const hasRefTimes = vi => { const V = S && S.v[vi], r = V && V.r && V.r[settings().rec]; return !!(r && r.s && r.s.length) || !V || !V.r; };
async function playRef(vi, w0, w1) {
  const p = await prepVerse(vi); if (!p) return 0;
  const wt = p.wt; if (!wt[w0] || !wt[w1]) return 0;
  return play(p.buf, wt[w0][0] / 100 - 0.1, wt[w1][1] / 100 + 0.2);
}
async function playRefThenUser(vi, w0, w1) {
  const d = await playRef(vi, w0, w1);
  setTimeout(() => playUser(vi, w0, w1), (d + 0.5) * 1000);
}
// mots concernés par une correction (une fin de verset changée en couvre plusieurs)
function wordsOf(vi, it) {
  const n = S.v[vi].w.length, z = it.asr, i0 = z && z.items[0];
  if (!i0) return [it.w, it.w];
  if (i0.kind === "fin" || i0.kind === "fin-oubliee") return [it.w, n - 1];
  if (i0.kind === "debut-oublie") return [0, Math.min(n - 1, it.w + Math.max(0, (i0.n || 1) - 1))];
  if (i0.kind === "mutashabih") return [it.w, Math.min(n - 1, it.w + Math.max(1, i0.span || 1) - 1)];
  if (i0.kind === "glisse") return [Math.max(0, it.w - 1), Math.min(n - 1, it.w + 2)];
  if (i0.kind === "ordre") return [it.w, Math.min(n - 1, it.w + 1)];
  if (i0.kind === "verset-saute") return [0, n - 1];
  return [it.w, it.w];
}
const ICO_PLAY = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M8 5v14l11-7z"/></svg>', ICO_BOTH = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M3 5v14l7-7-7-7Zm8 0v14l10-7-10-7Z"/></svg>';
function playRow(vi, it, res) {
  const row = el("div", "play-row");
  const mk = (cls, ico, t, sub, fn, ok) => { const b = el("button", "pbtn " + cls); b.innerHTML = ico; b.appendChild(el("span", null, t)); b.appendChild(el("small", null, sub)); b.disabled = !ok; b.onclick = async () => { b.classList.add("playing"); const d = await fn(); setTimeout(() => b.classList.remove("playing"), Math.max(300, (d || 0) * 1000)); }; row.appendChild(b); };
  const [w0, w1] = wordsOf(vi, it), name = (res && res.recName) || recInfo(settings().rec).short;
  // durées repérées par la comparaison au son du récitateur (worker) : leurs propres extraits ; sinon, mot par mot
  const dtwU = res && res.usrBuf && (it.usrW || it.usr), dtwR = res && res.refBuf && (it.refW || it.ref);
  const uOk = !!dtwU || !!userSpan(vi, Math.max(0, w0 - (it.asr && isMemoZ(it.asr) ? 1 : 0)), w1), rOk = !!dtwR || hasRefTimes(vi);
  const pu = () => dtwU ? playClip(it, res, "usr") : playUser(vi, Math.max(0, w0 - (it.asr && isMemoZ(it.asr) && !userSpan(vi, w0, w1) ? 1 : 0)), w1);
  const pr = () => dtwR ? playClip(it, res, "ref") : playRef(vi, w0, w1);
  mk("me", ICO_PLAY, "Ta voix", "ce que tu as dit", pu, uOk);
  mk("ref", ICO_PLAY, name, "comment le dire", pr, rOk);
  mk("both", ICO_BOTH, "Lui, puis toi", "pour comparer", async () => { const d = await pr(); setTimeout(pu, ((d || 0) + 0.5) * 1000); return (d || 0) + 1.5; }, uOk && rOk);
  return row;
}

// « temps » dessinés : ce qu'il fallait, ce que tu as fait
function dots(n, max, cls) {
  const box = el("span", "dots " + cls);
  for (let k = 0; k < max; k++) { const f = Math.max(0, Math.min(1, n - k)); const d = el("i", f >= 1 ? "on" : f > 0 ? "half" : ""); box.appendChild(d); }
  return box;
}
function beats(it, res) {
  if (it.exp == null || it.got == null || it.asr) return null;
  const want = it.refGot != null ? Math.max(1, it.refGot) : it.exp;
  const max = Math.min(12, Math.max(want, it.exp + (it.type === "muttasil" || it.type === "munfasil" ? 1 : 0), Math.ceil(it.got)));
  const b = el("div", "beats");
  const row = (lab, n, cls) => { const r = el("div", "beat-row"); r.appendChild(el("span", "beat-lab", lab)); r.appendChild(dots(n, max, cls)); r.appendChild(el("span", "beat-n", tps(n))); return r; };
  b.appendChild(row(it.refGot != null || it.type === "arid" ? (res && res.recName) || "Récitateur" : "Attendu", want, "ref"));
  b.appendChild(row("Toi", it.got, "usr"));
  if (it.refGot != null) b.appendChild(el("p", "bar-note", `Mesuré à ton rythme : ${(res && res.recName) || "le récitateur"} tient ce madd ${tps(it.refGot)}, la règle en demande ${it.type === "muttasil" || it.type === "munfasil" ? "4 à 5" : it.type === "arid" ? "2, 4 ou 6" : it.exp}.`));
  return b;
}

// enveloppe du son (pour dessiner où la voix est tenue)
function envelope(buf, t0, t1, n) {
  const out = new Float32Array(n); if (!buf) return out;
  const d = buf.getChannelData(0), sr = buf.sampleRate;
  const a = Math.max(0, Math.floor(t0 * sr)), b = Math.min(d.length, Math.floor(t1 * sr));
  if (b - a < n) return out;
  const step = (b - a) / n; let mx = 1e-6;
  for (let k = 0; k < n; k++) { let s2 = 0, c = 0; const s = Math.floor(a + k * step), e = Math.floor(a + (k + 1) * step); for (let q = s; q < e; q += 2) { s2 += d[q] * d[q]; c++; } out[k] = Math.sqrt(s2 / Math.max(1, c)); mx = Math.max(mx, out[k]); }
  for (let k = 0; k < n; k++) out[k] = Math.pow(out[k] / mx, 0.6);
  return out;
}
const recIdOf = key => +String(key).split("|")[0];
// les lignes du schéma : chaque récitateur, puis toi (même mot, chacun à sa propre vitesse)
function letterRows(vi, it, res) {
  const rows = [];
  if (it.refL && res.refBuf) rows.push({ who: res.recName || "Récitateur", B: it.refL, off: 0, buf: res.refBuf, li: it.li, ref: true });
  for (const a of it.alts || []) {
    const buf = bufs.get(a.key); if (!buf || !a.refL) continue;
    rows.push({ who: recInfo(recIdOf(a.key)).short, B: a.refL, off: 0, buf, li: a.li != null ? a.li : it.li, ref: true });
  }
  if (it.usrL && res.usrBuf) rows.push({ who: "Toi", B: it.usrL, off: res.uOff || 0, buf: res.usrBuf, li: it.li, ref: false });
  return rows;
}
function letterChart(vi, it, res) {
  const rows = letterRows(vi, it, res);
  if (!it.lets || rows.length < 2 || !rows.some(r => !r.ref)) return null;
  const NS = "http://www.w3.org/2000/svg", W = 1000, RH = 74, GAP = 16, top = 6;
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${rows.length * (RH + GAP) + top}`); svg.setAttribute("class", "lchart"); svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Durée de chaque lettre du mot, chez les récitateurs et chez toi");
  const mk = (tag, at, txt) => { const e = document.createElementNS(NS, tag); for (const k in at) e.setAttribute(k, at[k]); if (txt != null) e.textContent = txt; svg.appendChild(e); return e; };
  rows.forEach((r, ri) => {
    const y = top + ri * (RH + GAP), B = r.B, tot = Math.max(1, B[B.length - 1] - B[0]);
    // positions à l'écran : chaque lettre garde au moins une petite largeur (l'alignement peut en écraser une)
    const L = B.length - 1, minW = Math.min(0.04, 0.5 / L);
    const raw = []; for (let k = 0; k < L; k++) raw.push(Math.max(0, B[k + 1] - B[k]) / tot);
    const extra = raw.reduce((q, v) => q + Math.max(0, minW - v), 0), big = raw.reduce((q, v) => q + (v > minW ? v - minW : 0), 0);
    const wd = raw.map(v => v <= minW ? minW : minW + (v - minW) * Math.max(0, 1 - extra / Math.max(1e-6, big)));
    const P = [0]; wd.forEach(v => P.push(P[P.length - 1] + v));
    const X = f => { // f : borne d'origine -> position (de droite à gauche, comme l'arabe)
      let k = 0; while (k < L - 1 && f > B[k + 1]) k++;
      const a = B[k], b = B[k + 1], u = b > a ? Math.max(0, Math.min(1, (f - a) / (b - a))) : 0;
      return W - (P[k] + u * wd[k]) / P[L] * W;
    };
    const t0 = fsec(B[0]) + r.off, t1 = fsec(B[B.length - 1]) + r.off;
    // lettres
    for (let k = 0; k < B.length - 1; k++) {
      const x1 = W - P[k] / P[L] * W, x0 = W - P[k + 1] / P[L] * W, w = Math.max(0, x1 - x0);
      const isM = k === r.li;
      mk("rect", { x: x0 + 1, y, width: Math.max(0, w - 2), height: RH, rx: 8, class: "lc-box" + (isM ? (r.ref ? " lc-ref" : " lc-usr lc-" + it.kind) : "") });
      if (w > 34 && it.lets[k]) mk("text", { x: x0 + w / 2, y: y + RH * 0.42, class: "lc-let" + (isM ? " lc-on" : ""), "text-anchor": "middle", "dominant-baseline": "central" }, disp(it.lets[k]));
      if (isM && w > 60) mk("text", { x: x0 + w / 2, y: y + RH - 12, class: "lc-dur", "text-anchor": "middle" }, (Math.round((fsec(B[k + 1]) - fsec(B[k])) * 10) / 10).toFixed(1).replace(".", ",") + " s");
    }
    // la voix (enveloppe)
    const env = envelope(r.buf, t0, t1, 160);
    let d = ""; env.forEach((v, k) => { const f = B[0] + (k + 0.5) / env.length * tot, x = X(f), yy = y + RH - 4 - v * (RH * 0.5); d += (k ? "L" : "M") + x.toFixed(1) + " " + yy.toFixed(1); });
    mk("path", { d, class: "lc-env" });
    mk("text", { x: 8, y: y + 18, class: "lc-who" }, r.who);
    // toucher une ligne : écouter ce mot chez cette personne
    const hit = mk("rect", { x: 0, y, width: W, height: RH, fill: "transparent", class: "lc-hit" });
    hit.addEventListener("click", () => play(r.buf, t0 - 0.12, t1 + 0.2));
  });
  const box = el("div", "lchart-box");
  box.appendChild(el("div", "lc-h", "Lettre par lettre"));
  box.appendChild(svg);
  box.appendChild(el("p", "lc-note", "Chaque case est une lettre, sa largeur est le temps qu'elle dure dans le mot (de droite à gauche). La case colorée est la voyelle longue. Touche une ligne pour l'écouter."));
  return box;
}
function refButtons(vi, it, res) {
  const acts = el("div", "acts");
  const both = el("button", "btn primary", "▶ Lui, puis toi"); both.onclick = () => playBoth(it, res);
  const me = el("button", "btn", "▶ Toi"); me.onclick = () => playClip(it, res, "usr");
  const main = el("button", "btn", "▶ " + (res.recName || "Récitateur")); main.onclick = () => playClip(it, res, "ref");
  if (!res.usrBuf || !(it.usrW || it.usr)) { me.disabled = true; both.disabled = true; }
  if (!res.refBuf) { main.disabled = true; both.disabled = true; }
  acts.append(both, me, main);
  for (const a of it.alts || []) {
    const buf = bufs.get(a.key), seg = a.refW || (a.refL && [a.refL[0], a.refL[a.refL.length - 1]]); if (!buf || !seg) continue;
    const b = el("button", "btn", "▶ " + recInfo(recIdOf(a.key)).short);
    b.onclick = () => { const c = span(seg, 0); play(buf, c[0], c[1]); };
    acts.appendChild(b);
  }
  return acts;
}
// le mot, avec la lettre fautive en couleur (voyelle, lettre, madd…)
const LETTER_OF = { "ء": "ءأإؤئٔ", "ا": "اٰآ", "ۥ": "وۥ", "ۦ": "يىۦ", "ں": "ن", "۾": "مب", "ي": "يى" };
function letterSpan(txt, at) {
  if (!at || !at.c) return null;
  const set = LETTER_OF[at.c] || at.c, cl = clusters(txt);
  let n = 0, last = null;
  for (const c of cl) if (set.includes(txt[c[0]])) { if (n === at.occ) return c; n++; last = c; }
  return last;
}
function wordWithLetter(vi, it) {
  const box = el("div", "word"), txt = wordText(vi, it.w);
  if (it.lets && it.li != null && it.lets[it.li] && it.kind !== "diff") { it.lets.forEach((l, k) => box.appendChild(el("span", k === it.li || k === it.li - 1 ? "hl" : null, disp(l)))); return box; }
  const i0 = it.asr && it.asr.items.find(i => i.at && !i.weak);
  const c = i0 && !isMemoZ(it.asr) ? letterSpan(txt, i0.at) : null;
  if (!c) { box.textContent = txt; return box; }
  box.append(txt.slice(0, c[0]), el("span", "hl", txt.slice(c[0], c[1])), txt.slice(c[1]));
  return box;
}
// « Tu as dit » / « Il faut dire », côte à côte
function compareBox(vi, it) {
  let pairs = [], notes = [];
  if (it.asr) ({ pairs, notes } = asrPairs(it.asr));
  else if (it.syl && it.exp != null && it.got != null && it.kind !== "ok" && it.kind !== "diff") pairs = [[stretch(it.syl, (it.got - 1) * 2) + `  (${tps(it.got)})`, stretch(it.syl, (it.exp - 1) * 2) + `  (${tps(it.exp)})`]];
  if (!pairs.length && !notes.length) return null;
  const box = el("div", "cmp");
  pairs.slice(0, 2).forEach(([said, want]) => {
    if (said) { const c = el("div", "cmp-col bad"); c.appendChild(el("span", null, "Tu as dit")); const b = el("bdi", null, said); b.dir = "rtl"; c.appendChild(b); box.appendChild(c); }
    if (want) { const c = el("div", "cmp-col good" + (said ? "" : " wide")); c.appendChild(el("span", null, said ? "Il faut dire" : "À dire")); const b = el("bdi", null, want); b.dir = "rtl"; c.appendChild(b); box.appendChild(c); }
  });
  notes.forEach(t => box.appendChild(elr("p", "cmp-note", t)));
  return box;
}
// comment le dire : la syllabe étirée, telle que tu l'as dite et telle qu'il faut la dire
const stretch = (syl, n) => { const t = disp(syl || ""); if (t.length < 2) return t; const k = Math.max(0, Math.min(10, Math.round(n))); const cut = t.length - 1; return t.slice(0, cut) + "ـ".repeat(k) + t.slice(cut); };
function howTo(it) {
  if (!it.syl || it.exp == null || it.got == null || it.kind === "ok" || it.kind === "diff") return null;
  const box = el("div", "howto");
  const row = (lab, n, cls) => { const r = el("div", "ht-row " + cls); r.appendChild(el("span", "ht-lab", lab)); const a = el("bdi", "ht-ar", stretch(it.syl, (n - 1) * 2)); a.dir = "rtl"; r.appendChild(a); r.appendChild(el("span", "ht-n", tps(n))); return r; };
  box.appendChild(el("div", "ht-h", "Comment le dire"));
  box.appendChild(row("Tu as dit", it.got, "usr k-" + it.kind));
  box.appendChild(row("À dire", it.exp, "ref"));
  return box;
}
function card(vi, it, num, res) {
  const cat = it.kind === "ok" ? "ok" : catOf(it);
  const c = el("article", "card c-" + cat); c.id = "it-" + vi + "-" + it.mi + "-" + it.w;
  const head = el("div", "card-head");
  head.appendChild(el("span", "cat", cat === "ok" ? "Juste" : CATS[cat]));
  head.appendChild(el("span", "card-ref", `Verset ${S.v[vi].n} · mot ${it.w + 1}`));
  c.appendChild(head);
  c.appendChild(el("h3", "card-title", headline(it)));
  c.appendChild(wordWithLetter(vi, it));
  const cmp = compareBox(vi, it); if (cmp) c.appendChild(cmp);
  c.appendChild(elr("p", "say", verdictLine(it)));
  const bt = beats(it, res); if (bt) c.appendChild(bt);
  if (it.kind !== "verset-saute") c.appendChild(playRow(vi, it, res));
  if (it.kind !== "ok") { const tip = el("div", "tip"); tip.appendChild(el("b", null, "Comment faire")); rich(tip, advice(it)); c.appendChild(tip); }
  // pour aller plus loin (replié)
  const more = el("details", "more"); more.appendChild(el("summary", null, "Plus de détails"));
  const lc = letterChart(vi, it, res); if (lc) more.appendChild(lc);
  more.appendChild(elr("p", "why", rule(it)[1]));
  if (it.ref || it.refW) more.appendChild(refButtons(vi, it, res));
  if (it.voice && it.kind !== "diff") more.appendChild(el("p", "bar-note", "Mesuré sur ta voix, à ton rythme : ta syllabe courte habituelle sert d'unité (1 temps). Le nombre de temps attendu suit la lecture de Hafs telle qu'al-Husary l'applique."));
  else if (it.compared > 1 && it.kind !== "ok" && it.kind !== "diff") more.appendChild(el("p", "bar-note", `Écart confirmé avec chaque récitateur de comparaison, en tenant compte de ton rythme${store.get("voice", null) ? " et de ta voix" : ""}.`));
  c.appendChild(more);
  return c;
}

// le verset en entier, mots colorés : on voit tout de suite où sont les corrections
function versePreview(vi, res, onWord) {
  const box = el("div", "vp");
  const bad = res.items.filter(isBad), ok = res.items.filter(i => i.kind === "ok");
  const byW = new Map(); bad.forEach((it, k) => { if (!byW.has(it.w)) byW.set(it.w, [it, k + 1]); });
  const okW = new Set(ok.map(i => i.w));
  S.v[vi].w.forEach((x, wi) => {
    const hit = byW.get(wi);
    const w = el("span", "vp-w" + (hit ? " bad c-" + catOf(hit[0]) : okW.has(wi) ? " ok" : ""), disp(x[0]));
    if (hit) w.onclick = () => onWord(hit[0]);
    box.appendChild(w); box.appendChild(document.createTextNode(" "));
  });
  box.appendChild(el("span", "vp-end", S.v[vi].e ? disp(S.v[vi].e[0]) : String(S.v[vi].n)));
  return box;
}
function legend(items) {
  const l = el("div", "legend"), have = new Set((items || []).filter(isBad).map(catOf));
  [["ok", "juste"], ["mem", "mémorisation"], ["pron", "prononciation"], ["tj", "tajwid"], ["waqf", "arrêts"]].forEach(([k, t]) => { if (k !== "ok" && items && !have.has(k)) return; const i = el("span", "lg"); i.appendChild(el("i", "lg-" + k)); i.appendChild(document.createTextNode(t)); l.appendChild(i); });
  return l;
}
function maddCounts(items) {
  const m = items.filter(i => i.type !== "diff" && i.type !== "asr" && i.kind !== "diff" && i.kind !== "nf");
  return { all: m.length, ok: m.filter(i => i.kind === "ok").length };
}
function openWord(vi, wi) {
  const V = S && S.v[vi]; if (!V) return;
  const body = openSheet(`Verset ${V.n} · mot ${wi + 1}`);
  const res = results[vi];
  const its = res ? res.items.filter(it => it.w === wi && it.kind !== "nf") : [];
  const bad = its.filter(isBad);
  if (res && its.length) {
    const order = res.items.filter(isBad);
    (bad.length ? bad : its).forEach(it => body.appendChild(card(vi, it, bad.length ? order.indexOf(it) + 1 : "✓", res)));
  } else if (live[vi] && live[vi].some(x => x.w === wi)) {
    const x = live[vi].filter(q => q.w === wi).pop();
    const it = { w: wi, type: x.type, kind: x.kind, syl: x.syl, ratio: x.ratio };
    const c = el("article", "card k-" + x.kind);
    const top = el("div", "card-top"), tt = el("div");
    tt.appendChild(el("div", "verdict", headline(it))); tt.appendChild(el("div", "rule", rule(it)[0] + (x.syl ? " · " + disp(x.syl) : "")));
    top.appendChild(tt); top.appendChild(el("div", "word", disp(V.w[wi][0]))); c.appendChild(top);
    c.appendChild(el("p", "say", `Repéré pendant que tu récitais : environ ${String(Math.round(x.usrS * 10) / 10).replace(".", ",")} s, le récitateur ${String(Math.round(x.refS * 10) / 10).replace(".", ",")} s à ton rythme.`));
    const fix = el("p", "fix"); fix.appendChild(el("strong", null, "Conseil : ")); fix.appendChild(document.createTextNode(advice(it))); c.appendChild(fix);
    c.appendChild(el("p", "why", "Le détail lettre par lettre et l'écoute arrivent à la fin du verset, dès que tu fais une pause."));
    body.appendChild(c);
  } else {
    body.appendChild(el("p", "empty", "Pas d'erreur repérée sur ce mot."));
  }
  if (res) { const b = el("button", "btn", "Voir tout le verset"); b.onclick = () => openVerse(vi); body.appendChild(b); }
}
function retryVerse(vi) {
  closeSheet();
  if (rec) { worker.postMessage({ t: "goto", i: vi, w: 0 }); return; }
  selectVerse(vi, true);
  setStatus(`Verset ${S.v[vi].n} : touche le micro pour le réciter à nouveau.`);
}
function openRecPicker() {
  const body = openSheet("Récitateur de référence");
  const st = settings();
  body.appendChild(el("p", "fix", "Ta récitation est comparée à ce récitateur. Tous les quatre sont reconnus pour la rigueur de leur tajwid."));
  RECITERS.forEach(r => {
    const b = el("button", "vrow" + (r.id === st.rec ? " sel" : ""));
    b.appendChild(el("span", null, r.name));
    b.appendChild(el("span", "pill " + (r.id === st.rec ? "ok" : ""), r.id === st.rec ? "✓ Choisi" : "Choisir"));
    b.onclick = () => { if (rec) return; saveSettings({ rec: r.id }); prep.clear(); updateRecChip(); prepAround(cur); openRecPicker(); };
    body.appendChild(b);
  });
  const lab = el("label", "vrow");
  const cb = el("input"); cb.type = "checkbox"; cb.checked = !!st.multi;
  cb.onchange = () => saveSettings({ multi: cb.checked });
  const t = el("span", null, "Bilan croisé : ne compter un madd faux que s'il s'écarte de tous les récitateurs");
  lab.append(t, cb); body.appendChild(lab);
  if (rec) body.appendChild(el("p", "bar-note", "Arrête l'enregistrement pour changer de récitateur."));
}

function openSheet(title) { $("sheetTitle").textContent = title; $("sheetBody").textContent = ""; $("sheet").hidden = false; return $("sheetBody"); }
function closeSheet() { $("sheet").hidden = true; if (rec && rec.scanning && !rec.inSurah) stopRec(); }

function openVerse(vi) {
  const res = results[vi];
  const body = openSheet(`Verset ${S.v[vi].n}`);
  if (!res) { body.appendChild(el("p", "empty", "Ce verset n'a pas encore été récité.")); return; }
  const bad = res.items.filter(isBad), good = res.items.filter(i => i.kind === "ok"), nb = countBad(res.items);
  const mc = maddCounts(res.items);
  const sc = el("div", "score " + (nb ? "warn" : "good"));
  const top = el("div", "score-top");
  const t = el("div"); t.appendChild(el("div", "score-main", nb ? `${nb} point${nb > 1 ? "s" : ""} à corriger` : "Rien à corriger ✓"));
  if (mc.all) t.appendChild(el("div", "score-sub", `${mc.ok} madd sur ${mc.all} bien tenu${mc.ok > 1 ? "s" : ""} · ${res.voice ? "mesuré sur ta voix, à ton rythme (règles d'al-Husary)" : `comparé à ${res.nRefs > 1 ? res.nRefs + " récitateurs" : res.recName}, à ton rythme`}`));
  top.appendChild(t);
  if (mc.all) top.appendChild(ring(mc.ok / mc.all));
  sc.appendChild(top); body.appendChild(sc);
  const jump = it => { const c = document.getElementById("it-" + vi + "-" + it.mi + "-" + it.w); if (c) { c.scrollIntoView({ block: "start", behavior: "smooth" }); c.classList.add("flash"); setTimeout(() => c.classList.remove("flash"), 900); } };
  body.appendChild(versePreview(vi, res, jump));
  body.appendChild(legend(res.items));
  // (un écart qui couvre plusieurs mots — fin changée, mots dans le désordre — n'a qu'une fiche, sur son premier mot)
  bad.forEach((it, i) => { if (!(it.asr && it.asr.items[0] && it.asr.items[0].cont)) body.appendChild(card(vi, it, i + 1, res)); });
  if (good.length) {
    const d = el("details", "oklist"); d.appendChild(el("summary", null, `Voir les ${good.length} madd bien tenu${good.length > 1 ? "s" : ""}`));
    good.forEach(it => d.appendChild(card(vi, it, "✓", res)));
    body.appendChild(d);
  }
  const acts = el("div", "acts sticky-acts");
  const again = el("button", "btn primary", "Réciter ce verset à nouveau"); again.onclick = () => retryVerse(vi);
  const lst = el("button", "btn", "Écouter le verset"); lst.onclick = () => { if (res.refBuf) play(res.refBuf, 0, res.refBuf.duration); };
  acts.append(again, lst);
  if (!H) { const lv = el("button", "btn", "L'apprendre"); lv.onclick = () => { closeSheet(); startLearn(vi); }; acts.appendChild(lv); }
  body.appendChild(acts);
}
function ring(f) {
  const r = el("div", "ring"); r.style.setProperty("--p", Math.round(f * 100));
  r.appendChild(el("b", null, Math.round(f * 100) + " %")); return r;
}

function openReport() {
  if (!S) return;
  const body = openSheet(`Bilan · ${S.c.n}`);
  const done = results.map((r, i) => [r, i]).filter(([r]) => r && (!r.stub || r.items.length));
  if (!done.length) { body.appendChild(el("p", "empty", "Récite au moins un verset pour voir ton bilan.")); return; }
  const all = done.flatMap(([r]) => r.items);
  const totBad = countBad(all), mc = maddCounts(all);
  const sc = el("div", "score " + (totBad ? "warn" : "good"));
  const top = el("div", "score-top"), t = el("div");
  t.appendChild(el("div", "score-main", totBad ? `${totBad} point${totBad > 1 ? "s" : ""} à corriger` : "Aucune erreur ✓"));
  const recited = done.filter(([r]) => !r.stub).length;
  t.appendChild(el("div", "score-sub", `${recited} verset${recited > 1 ? "s" : ""} récité${recited > 1 ? "s" : ""}${mc.all ? ` · ${mc.ok} madd sur ${mc.all} justes` : ""}`));
  top.appendChild(t); if (mc.all) top.appendChild(ring(mc.ok / mc.all));
  sc.appendChild(top); body.appendChild(sc);
  // par règle : où sont tes points faibles
  const groups = [["tabii", "Madds naturels (2 temps)"], ["long", "Madds longs (4 à 6 temps)"], ["arid", "Fins de verset"], ["ghunna", "Ghunna (2 temps)"], ["extra", "Voyelles courtes"]];
  const gOf = it => it.type === "tabii" || it.type === "gen" ? "tabii" : it.type === "arid" ? "arid" : it.type === "ghunna" ? "ghunna" : it.type === "extra" ? "extra" : it.type === "diff" || it.type === "asr" ? null : "long";
  const box = el("div", "rules");
  let tip = null, worst = 0;
  groups.forEach(([g, lab]) => {
    const its = all.filter(i => i.kind !== "nf" && gOf(i) === g); if (!its.length) return;
    const ok = its.filter(i => i.kind === "ok").length, sh = its.filter(i => i.kind === "court").length, lg = its.filter(i => i.kind === "long").length;
    // (vert : juste ; violet : à corriger)
    const r = el("div", "rule-row");
    r.appendChild(el("span", "rr-lab", lab));
    const bar = el("div", "rr-bar"); [["ok", ok], ["court", sh], ["long", lg]].forEach(([k, n]) => { if (!n) return; const f = el("i", "rr-" + k); f.style.flex = n; bar.appendChild(f); });
    r.appendChild(bar); r.appendChild(el("span", "rr-n", g === "extra" ? `${lg}` : `${ok}/${its.length}`));
    box.appendChild(r);
    const badN = sh + lg;
    if (g !== "extra" && badN >= 2 && badN / its.length > worst) { worst = badN / its.length; tip = sh >= lg ? `Tu raccourcis souvent les ${lab.toLowerCase().replace(/ \(.*/, "")} : prends le temps de compter.` : `Tu allonges souvent les ${lab.toLowerCase().replace(/ \(.*/, "")} : garde un rythme régulier.`; }
  });
  if (box.children.length) { body.appendChild(el("h3", "sub-h", "Par règle")); body.appendChild(box); }
  // les 4 familles d'un coup d'œil
  const fam = { mem: 0, pron: 0, tj: 0, waqf: 0 };
  all.forEach(it => { if (isBad(it) && !isCont(it)) fam[catOf(it)]++; });
  if (totBad) {
    const fb = el("div", "h-stats");
    Object.keys(fam).forEach(k => { const c = el("div", "h-stat"); const b = el("b", null, String(fam[k])); b.style.color = `var(--${k})`; c.appendChild(b); c.appendChild(el("span", null, CATS[k])); fb.appendChild(c); });
    body.appendChild(fb);
  }
  const kinds = errorKinds(all);
  if (kinds.length) {
    body.appendChild(el("h3", "sub-h", "Par type d'erreur"));
    const kb = el("div", "rules");
    kinds.forEach(([lab, n]) => { const r = el("div", "rule-row"); r.appendChild(el("span", "rr-lab", lab)); const bar = el("div", "rr-bar"); const f = el("i", "rr-" + (KIND_FAM[lab] || "tj")); f.style.flex = n; bar.appendChild(f); const rest = el("i"); rest.style.flex = Math.max(0, kinds[0][1] - n); bar.appendChild(rest); r.appendChild(bar); r.appendChild(el("span", "rr-n", String(n))); kb.appendChild(r); });
    body.appendChild(kb);
    const [lab, n] = kinds[0];
    if (n >= 2) tip = (tip ? tip + " " : "") + `Ce qui revient le plus : ${lab.toLowerCase()} (${n} fois).` + (KIND_TIP[lab] ? " " + KIND_TIP[lab] : "");
  }
  if (tip) body.appendChild(el("p", "h-tip", tip));
  body.appendChild(el("h3", "sub-h", "Verset par verset"));
  done.forEach(([r, i]) => {
    const n = countBad(r.items);
    const b = el("button", "vrow");
    const l = el("span", "vr-l"); l.appendChild(el("b", null, `Verset ${S.v[i].n}`));
    const dt = el("span", "vr-dots"); r.items.filter(x => x.kind !== "nf" && !isCont(x)).forEach(x => dt.appendChild(el("i", "d-" + (isBad(x) ? catOf(x) : x.kind))));
    l.appendChild(dt); b.appendChild(l);
    b.appendChild(el("span", "pill " + (n ? "warn" : "ok"), n ? `${n} à corriger` : "✓ Bien"));
    b.onclick = () => openVerse(i);
    body.appendChild(b);
  });
}

// genre de chaque correction, pour le bilan
const KIND_GROUPS = [
  ["Glissements vers un verset qui ressemble", z => z.items.some(i => i.kind === "glisse" || i.kind === "mutashabih")],
  ["Versets sautés", z => z.items.some(i => i.kind === "verset-saute")],
  ["Débuts et fins de versets", z => z.items.some(i => ["fin", "fin-oubliee", "debut-oublie"].includes(i.kind) || i.kind === "change" && i.start || i.part)],
  ["Mots oubliés, ajoutés ou changés", z => !!z.alt || z.items.some(i => ["oubli", "change", "ajout", "ordre"].includes(i.kind))],
  ["Petits mots de liaison (وَ، فَ…)", z => z.items.some(i => i.kind === "lettre" && i.missing && i.start)],
  ["Voyelles (harakât)", z => z.items.some(i => i.kind === "voyelle")],
  ["Lettres qui se ressemblent ou avalées", z => z.items.some(i => i.kind === "lettre" || i.kind === "hamza")],
  ["Tajwid : idghâm, ikhfâ', iqlâb, lâm solaire, chadda", z => z.items.some(i => ["idgham", "ikhfa", "iqlab", "izhar", "lam", "wasl", "chadda"].includes(i.kind))],
  ["Voyelles brèves traînées", z => z.items.some(i => i.kind === "allonge")],
  ["Arrêts mal placés", z => z.items.some(i => i.kind === "arret" || i.kind === "coupure")]
];
const KIND_FAM = { "Glissements vers un verset qui ressemble": "mem", "Versets sautés": "mem", "Débuts et fins de versets": "mem", "Mots oubliés, ajoutés ou changés": "mem", "Petits mots de liaison (وَ، فَ…)": "pron", "Voyelles (harakât)": "pron", "Lettres qui se ressemblent ou avalées": "pron", "Tajwid : idghâm, ikhfâ', iqlâb, lâm solaire, chadda": "tj", "Voyelles brèves traînées": "tj", "Arrêts mal placés": "waqf", "Durées (madd, ghunna)": "tj" };
const KIND_TIP = {
  "Glissements vers un verset qui ressemble": "Relis côte à côte les versets qui se ressemblent et note ce qui les distingue.",
  "Débuts et fins de versets": "Travaille les jonctions : la fin d'un verset avec le début du suivant, d'affilée.",
  "Petits mots de liaison (وَ، فَ…)": "Regarde bien le début de chaque mot : un وَ ou un فَ change le sens.",
  "Lettres qui se ressemblent ou avalées": "Touche un mot marqué pour voir comment placer la lettre.",
  "Arrêts mal placés": "Arrête-toi aux signes d'arrêt ou en fin de verset, et reprends un peu avant si tu as dû couper."
};
function errorKinds(items) {
  const cnt = new Map();
  for (const it of items) {
    if (!isBad(it) || !it.asr || isCont(it)) continue;
    const g = KIND_GROUPS.find(([, f]) => f(it.asr));
    if (g) cnt.set(g[0], (cnt.get(g[0]) || 0) + 1);
  }
  const madd = items.filter(it => it.kind === "court" || it.kind === "long").length;
  if (madd) cnt.set("Durées (madd, ghunna)", madd);
  return [...cnt].sort((a, b) => b[1] - a[1]);
}
function showCalib(m) {
  const body = openSheet(m.ok ? "Ta voix est étalonnée" : "Étalonnage incomplet");
  if (!m.ok) {
    body.appendChild(el("p", "fix", `L'application n'a pu analyser que ${m.verses} verset${m.verses > 1 ? "s" : ""} sur ${m.total}. Récite au moins 3 versets en entier, calmement et dans un endroit calme, puis recommence.`));
    const b = el("button", "btn primary", "Recommencer"); b.onclick = () => { closeSheet(); openSurah(0, true); };
    body.appendChild(b);
    return;
  }
  const row = (label, value, good) => { const r = el("div", "vrow"); r.appendChild(el("span", null, label)); r.appendChild(el("span", "pill " + (good ? "ok" : "warn"), value)); body.appendChild(r); };
  const sc = el("div", "score good");
  sc.appendChild(el("div", "score-main", "C'est enregistré"));
  sc.appendChild(el("div", "score-sub", `${m.verses} versets analysés. L'application connaît maintenant ton timbre, ton volume, ton rythme et ta façon de tenir les madds.`));
  body.appendChild(sc);
  body.appendChild(el("h3", "sub-h", "Qualité de l'enregistrement"));
  const q = m.snr >= 35 ? ["Excellente", true] : m.snr >= 25 ? ["Bonne", true] : ["Trop de bruit", false];
  row("Ta voix par rapport au bruit ambiant", q[0], q[1]);
  const f = m.reached ? m.followed / m.reached : 0;
  row("Suivi de ta voix", `${m.followed} verset${m.followed > 1 ? "s" : ""} sur ${m.reached} suivis jusqu'au bout`, f >= 0.7);
  body.appendChild(el("h3", "sub-h", "Ta façon de tenir les madds"));
  const pct = (v, n) => { if (n < 2) return ["pas assez d'exemples", true]; const p = Math.round((v - 1) * 100); return [p === 0 ? "comme le récitateur" : p > 0 ? `${p} % plus long` : `${-p} % plus court`, Math.abs(p) <= 30]; };
  [["Madds naturels (2 temps)", m.bias.tabii, m.counts.tabii], ["Madds longs (4 à 6 temps)", m.bias.long, m.counts.long], ["Fins de verset", m.bias.arid, m.counts.arid]].forEach(([l, v, n]) => { const [t, g] = pct(v, n); row(l, t, g); });
  body.appendChild(el("p", "fix", "Ces petits écarts sont maintenant considérés comme ta façon normale de réciter : seules les vraies erreurs seront signalées."));
  if (!q[1]) body.appendChild(el("p", "fix", "Conseil : refais l'étalonnage dans une pièce plus calme, le téléphone ou la tablette à 20 à 30 cm de ta bouche."));
  if (f < 0.7) body.appendChild(el("p", "fix", "Conseil : le suivi a décroché sur certains versets. Pendant la récitation, tu peux toucher un mot pour te recaler, ou « Reprendre » pour recommencer le verset."));
  const b = el("button", "btn primary", "Retour à l'accueil"); b.onclick = () => { closeSheet(); location.hash = ""; };
  body.appendChild(b);
}


/* ---------- sens des versets : traduction française (Rachid Maach, QuranEnc) + mot à mot ---------- */
const frCache = new Map();
function loadFr(s) {
  if (!frCache.has(s)) frCache.set(s, fetch(`data/fr/${s}.json`).then(r => r.ok ? r.json() : null).catch(() => null).then(d => { if (!d) frCache.delete(s); return d; }));
  return frCache.get(s);
}
const frText = t => t.replace(/\[\d+\]/g, "").trim();
// mot à mot : en français (traduit une fois par l'IA, gardé sur l'appareil), sinon en anglais (quran.com)
function wordChips(V, vi) {
  const box = el("div", "wbw"), trs = [];
  V.w.forEach(x => {
    const c = el("span", "wbw-w");
    c.appendChild(el("span", "wbw-ar", disp(x[0])));
    const tr = el("span", "wbw-tr en", x[3] || ""); c.appendChild(tr); trs.push(tr);
    box.appendChild(c);
  });
  if (vi == null) vi = S ? S.v.indexOf(V) : -1;
  const note = el("p", "wbw-note");
  const fill = fr => { if (!fr) return false; fr.forEach((t, i) => { if (trs[i]) { trs[i].textContent = t; trs[i].classList.remove("en"); } }); note.textContent = ""; return true; };
  if (vi >= 0 && window.wbwFr) {
    const k = +V.k.slice(0, 3) + ":" + V.n, now = WFR.get(k);
    if (!(now && !now.then && fill(now))) {
      if (IA.has()) { note.textContent = "Mot à mot en français : traduction en cours…"; wbwFr(vi).then(fr => { if (!fill(fr)) note.textContent = "Mot à mot en anglais (traduction française indisponible pour l'instant)."; }).catch(e => { note.textContent = `Mot à mot en anglais (${e.message || "traduction impossible"}).`; }); }
      else note.textContent = "Mot à mot en anglais. Pour l'avoir en français, ajoute ta clé Gemini gratuite (onglet Arabe › Assistant).";
    }
  }
  const wrap = el("div", "wbw-box"); wrap.append(box, note);
  return wrap;
}
function glNote() {
  if (!S || !S.v.some(V => V.w.some(x => x[3]))) return el("p", "h-note", "Le mot à mot s'affichera une fois le texte rechargé avec une connexion internet.");
  return null;
}
function verseMeaning(vi, fr, open) {
  const V = S.v[vi];
  const d = el("details", "mv"); if (open) d.open = true;
  const sm = el("summary");
  sm.appendChild(el("span", "mv-n", String(V.n)));
  const t = fr && fr.find(x => x.n === V.n);
  sm.appendChild(el("span", "mv-fr", t ? frText(t.t) : "Traduction indisponible hors connexion."));
  d.appendChild(sm);
  const ar = el("p", "mv-ar"); ar.textContent = V.w.map(x => disp(x[0])).join(" "); d.appendChild(ar);
  d.appendChild(wordChips(V, vi));
  if (t && t.f) d.appendChild(el("p", "mv-note", t.f));
  return d;
}
function meaningList(from, to) {
  const box = el("div", "meaning"); box.appendChild(el("p", "empty", "Chargement du sens…"));
  const s = +S.v[from].k.slice(0, 3);
  loadFr(s).then(fr => {
    box.textContent = "";
    for (let vi = Math.max(0, from); vi <= to && vi < S.v.length; vi++) box.appendChild(verseMeaning(vi, fr, vi === from));
    const n = glNote(); if (n) box.appendChild(n);
    box.appendChild(el("p", "credit", "Traduction du sens : Rachid Maach (QuranEnc.com). Mot à mot : quran.com, mis en français par l'IA."));
  });
  return box;
}
function openMeaning(vi) {
  if (!S) return;
  vi = Math.max(0, Math.min(S.v.length - 1, vi));
  const body = openSheet(`Sens · ${S.c.n}, verset ${S.v[vi].n}`);
  const s = +S.v[vi].k.slice(0, 3);
  loadFr(s).then(fr => {
    if ($("sheet").hidden) return;
    body.textContent = "";
    body.appendChild(verseMeaning(vi, fr, true));
    const n = glNote(); if (n) body.appendChild(n);
    const acts = el("div", "acts");
    const pv = el("button", "btn", "← Verset précédent"), nx = el("button", "btn primary", "Verset suivant →");
    pv.disabled = vi === 0; nx.disabled = vi === S.v.length - 1;
    pv.onclick = () => openMeaning(vi - 1); nx.onclick = () => openMeaning(vi + 1);
    acts.append(pv, nx); body.appendChild(acts);
    body.appendChild(el("p", "credit", "Traduction du sens : Rachid Maach (QuranEnc.com). Mot à mot : quran.com, mis en français par l'IA."));
  });
}

/* ---------- mémorisation (hifz) : nouveau / révision récente / révision ancienne + répétition espacée ---------- */
const DAY = 864e5;
const dstr = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const dnum = s => { const [y, m, d] = s.split("-").map(Number); return Math.round(new Date(y, m - 1, d).getTime() / DAY); };
const addDays = (n, from) => { const b = from ? new Date(from.replace(/-/g, "/")) : new Date(Date.now()); return dstr(new Date(b.getFullYear(), b.getMonth(), b.getDate() + n, 12).getTime()); };
const LADDER = [1, 2, 4, 7];
const GRADES = [["Oublié", "Je n'y arrivais pas sans aide"], ["Difficile", "Avec des hésitations"], ["Bien", "Quelques petites hésitations"], ["Facile", "Fluide, sans réfléchir"]];
const hz = () => { const h = store.get("hifz", null) || {}; h.units = h.units || {}; h.log = h.log || []; return h; };
const saveHz = h => { if (h.log.length > 2000) h.log = h.log.slice(-2000); store.set("hifz", h); };
let H = null, pendingH = null;
const surName = s => (chapters[s - 1] && chapters[s - 1].n) || "Sourate " + s;
const unitLabel = u => `${surName(u.s)} · ${u.a === u.b ? "v. " + u.a : `v. ${u.a}–${u.b}`}`;
const KIND = { learn: "Nouveau", queue: "À apprendre", sabqi: "Révision récente", manzil: "Révision ancienne" };

async function addSurah(s, known) {
  const t = await loadText(s); if (!t) return false;
  const h = hz(); const groups = [];
  t.v.forEach(V => { const g = groups[groups.length - 1]; if (g && g.p === V.p && g.vs.length < 20) g.vs.push(V.n); else groups.push({ p: V.p, vs: [V.n] }); });
  const base = Date.now();
  groups.forEach((g, i) => {
    const id = `${s}-${g.vs[0]}`; if (h.units[id]) return;
    const u = { id, s, a: g.vs[0], b: g.vs[g.vs.length - 1], p: g.p, step: 0, iv: 0, ease: 2, reps: 0, lapses: 0, added: dstr() };
    if (known) Object.assign(u, { status: "manzil", iv: 14, due: addDays(1 + (Object.keys(h.units).length % 10)) });
    else Object.assign(u, { status: "queue", order: base + i });
    h.units[id] = u;
  });
  saveHz(h); return true;
}

// Répétition espacée FSRS (l'algorithme d'Anki, très utilisé en médecine) : chaque portion a une difficulté D (1 à 10)
// et une stabilité S (en jours : le temps au bout duquel tu as encore 90 % de chances de t'en souvenir).
// Note : 0 Oublié · 1 Difficile · 2 Bien · 3 Facile. Les premières révisions restent rapprochées (révision récente, sabqi).
const FW = [0.4072, 1.1829, 3.1262, 15.4722, 7.2102, 0.5316, 1.0651, 0.0234, 1.616, 0.1544, 1.0824, 1.9813, 0.0953, 0.2975, 2.2042, 0.2407, 2.9466, 0.5034, 0.6567];
const RETAIN = 0.9, DECAY = -0.5, FACTOR = 19 / 81, MAXIV = 60;
const clampD = d => Math.min(10, Math.max(1, d));
const fsD0 = G => clampD(FW[4] - Math.exp(FW[5] * (G - 1)) + 1);
const recall = (t, S) => Math.pow(1 + FACTOR * t / S, DECAY);
const ivOf = S => Math.max(1, Math.round(S / FACTOR * (Math.pow(RETAIN, 1 / DECAY) - 1)));
function fsInit(u) {
  if (u.fs) return u.fs;
  // portion venant de l'ancien système (ou « je la connais déjà ») : on part de son intervalle
  const S = Math.max(1, u.iv || 1), D = clampD(5 + (2 - (u.ease || 2)) * 4 + (u.lapses || 0) * 0.5);
  u.fs = { S, D, last: u.last || addDays(-Math.min(S, 30)) };
  return u.fs;
}
function retention(u) { if (!u.fs && (u.status === "sabqi" || u.status === "manzil")) fsInit(u); if (!u.fs) return null; const t = Math.max(0, dnum(dstr()) - dnum(u.fs.last)); return recall(t, u.fs.S); }
function schedule(u, g) {
  const G = g + 1, today = dstr();
  u.reps++;
  let fresh = false;
  if (!u.fs) {
    if (u.status === "learn" || u.status === "queue") { u.fs = { S: FW[G - 1], D: fsD0(G), last: today }; fresh = true; }
    else fsInit(u);
  }
  const f = u.fs;
  if (!fresh) {
    const t = Math.max(0, dnum(today) - dnum(f.last));
    if (t === 0) f.S = f.S * Math.exp(FW[17] * (G - 3 + FW[18])); // revue le même jour
    else {
      const R = recall(t, f.S);
      if (G === 1) f.S = Math.min(f.S, FW[11] * Math.pow(f.D, -FW[12]) * (Math.pow(f.S + 1, FW[13]) - 1) * Math.exp(FW[14] * (1 - R)));
      else f.S = f.S * (Math.exp(FW[8]) * (11 - f.D) * Math.pow(f.S, -FW[9]) * (Math.exp(FW[10] * (1 - R)) - 1) * (G === 2 ? FW[15] : 1) * (G === 4 ? FW[16] : 1) + 1);
    }
    f.D = clampD(FW[7] * fsD0(4) + (1 - FW[7]) * (f.D - FW[6] * (G - 3)));
  }
  f.S = Math.max(0.1, f.S); f.last = today; u.last = today;
  let iv = Math.min(MAXIV, ivOf(f.S));
  if (g === 0) { u.lapses = (u.lapses || 0) + (u.status === "manzil" ? 1 : 0); u.status = "sabqi"; u.step = 0; iv = 1; }
  else if (u.status === "learn" || u.status === "queue") { u.status = "sabqi"; u.step = g === 3 ? 1 : 0; iv = Math.min(iv, LADDER[u.step]); }
  else if (u.status === "sabqi") {
    u.step += g === 3 ? 2 : g === 2 ? 1 : 0.5; // « difficile » avance quand même, mais deux fois moins vite
    if (u.step >= LADDER.length) u.status = "manzil";
    else iv = Math.min(iv, LADDER[Math.floor(u.step)]); // révision récente : on ne s'éloigne pas trop vite
  }
  if (u.status === "manzil") iv = Math.max(g === 1 ? 2 : 3, iv);
  u.iv = iv; u.due = addDays(iv);
  return u;
}
function previewIv(u, g) { const c = schedule(JSON.parse(JSON.stringify(u)), g); return c.iv; }
const diffLabel = D => D < 4 ? "faible" : D < 6.5 ? "moyenne" : "élevée";

function plan() {
  const h = hz(), today = dstr(), us = Object.values(h.units);
  const due = us.filter(u => (u.status === "sabqi" || u.status === "manzil") && u.due && u.due <= today).sort((a, b) => a.due < b.due ? -1 : a.due > b.due ? 1 : a.s - b.s || a.a - b.a);
  const sabqi = due.filter(u => u.status === "sabqi"), manzil = due.filter(u => u.status === "manzil");
  let fresh = us.find(u => u.status === "learn" && (!u.due || u.due <= today)) || null;
  const learnedToday = h.log.some(e => e.mode === "nouveau" && dstr(e.t) === today && e.g > 0);
  let held = false;
  if (!fresh && !learnedToday && !us.some(u => u.status === "learn")) {
    const q = us.filter(u => u.status === "queue").sort((a, b) => a.order - b.order)[0];
    if (q) { if (due.length > 15) held = true; else fresh = q; }
  }
  return { fresh, sabqi, manzil, held, learnedToday, h };
}

function stats(h) {
  const us = Object.values(h.units), mem = us.filter(u => u.status === "sabqi" || u.status === "manzil");
  const verses = mem.reduce((s, u) => s + u.b - u.a + 1, 0);
  const days = new Set(h.log.map(e => dstr(e.t)));
  let streak = 0, d = dstr(); if (!days.has(d)) d = addDays(-1);
  while (days.has(d)) { streak++; d = addDays(-1, d); }
  const wk = h.log.filter(e => Date.now() - e.t < 7 * DAY).reduce((s, e) => s + (e.min || 0), 0);
  return { verses, units: mem.length, streak, wk: Math.round(wk), pages: new Set(mem.map(u => u.p)).size };
}

function hifzCard() {
  const box = $("hifzCard"); if (!box) return;
  const { fresh, sabqi, manzil } = plan(), st = stats(hz());
  box.textContent = "";
  const t = el("div"); t.appendChild(el("b", null, "Mon hifz"));
  const todo = sabqi.length + manzil.length + (fresh ? 1 : 0);
  t.appendChild(el("span", null, todo ? `Aujourd'hui : ${todo} portion${todo > 1 ? "s" : ""} à réciter` : st.units ? "Rien à réviser aujourd'hui ✓" : "Commence ton programme de mémorisation"));
  box.appendChild(t);
  const r = el("div", "hc-stats");
  r.appendChild(el("span", null, `🔥 ${st.streak} j`)); r.appendChild(el("span", null, `${st.verses} versets`));
  box.appendChild(r);
  box.onclick = () => { location.hash = "hifz"; };
}

function heat(h) {
  const per = {}; h.log.forEach(e => { const k = dstr(e.t); per[k] = (per[k] || 0) + (e.min || 1); });
  const g = el("div", "heat"); const today = new Date(); const offset = (today.getDay() + 6) % 7;
  const n = 7 * 12 + offset + 1;
  for (let i = n - 1; i >= 0; i--) {
    const k = dstr(Date.now() - i * DAY), v = per[k] || 0;
    const c = el("i", "lv" + (v === 0 ? 0 : v < 10 ? 1 : v < 25 ? 2 : v < 45 ? 3 : 4)); c.title = `${k} : ${Math.round(v)} min`;
    g.appendChild(c);
  }
  return g;
}

function renderHifz() {
  const v = $("hifz"); v.textContent = "";
  const bar = el("header", "bar");
  const back = el("button", "icon-btn"); back.setAttribute("aria-label", "Accueil"); back.innerHTML = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M15.4 5.4 14 4l-8 8 8 8 1.4-1.4L8.8 12z"/></svg>'; back.onclick = () => { location.hash = ""; };
  bar.appendChild(back); const tt = el("div", "bar-title"); tt.appendChild(el("span", "h-title", "Mon hifz")); tt.appendChild(el("span", "ar-name", "حِفْظ")); bar.appendChild(tt);
  const ob = el("button", "btn", "Objectif"); ob.onclick = () => { location.hash = "objectif"; }; bar.appendChild(ob);
  v.appendChild(bar);
  const P = plan(), h = P.h, st = stats(h);
  const sr = el("div", "h-stats");
  [[`${st.streak}`, "jours d'affilée"], [`${st.verses}`, "versets mémorisés"], [`${st.pages}`, "pages"], [`${st.wk} min`, "cette semaine"]].forEach(([a, b]) => { const c = el("div", "h-stat"); c.appendChild(el("b", null, a)); c.appendChild(el("span", null, b)); sr.appendChild(c); });
  v.appendChild(sr);
  const pr = el("div", "h-prog"); const fill = el("i"); fill.style.width = Math.max(0.5, st.verses / 6236 * 100).toFixed(2) + "%"; pr.appendChild(fill);
  v.appendChild(pr); v.appendChild(el("p", "h-note", `${(st.verses / 6236 * 100).toFixed(1).replace(".", ",")} % du Coran · ${st.verses} / 6236 versets`));
  lvCard(v);

  v.appendChild(el("h3", "sub-h", "Aujourd'hui"));
  const row = (u, mode, note) => {
    const b = el("button", "h-task m-" + mode);
    const l = el("span", "h-task-l"); l.appendChild(el("span", "h-kind", mode === "nouveau" ? "1 · Nouveau" : mode === "sabqi" ? "2 · Révision récente" : "3 · Révision ancienne"));
    l.appendChild(el("b", null, unitLabel(u))); l.appendChild(el("span", "h-sub", note));
    b.appendChild(l); b.appendChild(el("span", "h-go", "Commencer"));
    b.onclick = () => startHifz(u.id, mode);
    v.appendChild(b);
  };
  if (P.fresh) row(P.fresh, "nouveau", `page ${P.fresh.p} · écouter, répéter, puis réciter de mémoire`);
  else if (P.held) v.appendChild(el("p", "h-tip", "Pas de nouvelle portion aujourd'hui : tu as beaucoup de révisions en retard. Les maîtres du hifz le disent : on n'ajoute pas tant que l'ancien n'est pas solide."));
  else if (P.learnedToday) v.appendChild(el("p", "h-tip", "Nouvelle portion du jour apprise ✓. La suivante sera proposée demain."));
  const mem = u => { const R = retention(u); return R != null ? `mémoire estimée ${Math.round(R * 100)} % · difficulté ${diffLabel(u.fs.D)}` : "récite de mémoire"; };
  const wk = u => u.weak && u.weak.length ? ` · à surveiller : v. ${u.weak.slice(0, 4).join(", ")}` : "";
  P.sabqi.forEach(u => row(u, "sabqi", `revue n° ${(u.reps || 0) + 1} · ${mem(u)}${wk(u)}`));
  P.manzil.forEach(u => row(u, "manzil", `${mem(u)}${wk(u)}`));
  if (!P.fresh && !P.sabqi.length && !P.manzil.length && !P.held && !P.learnedToday) v.appendChild(el("p", "h-tip", Object.keys(h.units).length ? "Tout est à jour. Tu peux réciter librement ou ajouter une sourate." : "Ajoute une première sourate ci-dessous. Commence petit : une sourate courte de Juz ʿAmma, par exemple."));

  v.appendChild(el("h3", "sub-h", "Ajouter une sourate"));
  const add = el("div", "settings");
  const sel = el("select"); chapters.forEach(c => { const o = el("option", null, `${c.id}. ${c.n}`); o.value = c.id; sel.appendChild(o); }); sel.value = 114;
  const lab = el("label", "field"); lab.appendChild(el("span", null, "Sourate")); lab.appendChild(sel); add.appendChild(lab);
  const acts = el("div", "acts");
  const b1 = el("button", "btn primary", "À apprendre"), b2 = el("button", "btn", "Je la connais déjà");
  const go = async known => { b1.disabled = b2.disabled = true; const ok = await addSurah(+sel.value, known); if (!ok) { b1.disabled = b2.disabled = false; alertMsg(add, "Impossible de charger cette sourate. Vérifie ta connexion."); return; } renderHifz(); };
  b1.onclick = () => go(false); b2.onclick = () => go(true);
  acts.appendChild(b1); acts.appendChild(b2); add.appendChild(acts);
  add.appendChild(el("p", "h-note", "« Je la connais déjà » la place directement en révision ancienne, étalée sur les prochains jours."));
  v.appendChild(add);

  const us = Object.values(h.units);
  if (us.length) {
    v.appendChild(el("h3", "sub-h", "Mon programme"));
    const bySur = new Map(); us.forEach(u => { if (!bySur.has(u.s)) bySur.set(u.s, []); bySur.get(u.s).push(u); });
    const list = el("div", "h-list");
    [...bySur.entries()].sort((a, b) => a[0] - b[0]).forEach(([s, arr]) => {
      arr.sort((a, b) => a.a - b.a);
      const d = el("details", "h-sur"); const sm = el("summary");
      const memd = arr.filter(u => u.status === "sabqi" || u.status === "manzil").length;
      sm.appendChild(el("b", null, `${s}. ${surName(s)}`)); sm.appendChild(el("span", "pill " + (memd === arr.length ? "ok" : "warn"), `${memd}/${arr.length} portion${arr.length > 1 ? "s" : ""}`));
      d.appendChild(sm);
      arr.forEach(u => {
        const r = el("div", "vrow h-unit"); const l = el("span"); l.appendChild(el("b", null, u.a === u.b ? `v. ${u.a}` : `v. ${u.a}–${u.b}`)); l.appendChild(el("span", "h-sub", ` · ${KIND[u.status]}${u.due && u.status !== "queue" ? " · prochaine : " + fmtDay(u.due) : ""}`));
        const R = retention(u);
        if (R != null && u.status !== "queue") { const m = el("span", "mem " + (R >= 0.9 ? "hi" : R >= 0.75 ? "mid" : "lo"), Math.round(R * 100) + " %"); m.title = "Probabilité estimée de t'en souvenir aujourd'hui"; l.appendChild(m); }
        r.appendChild(l);
        const bt = el("button", "btn", u.status === "queue" ? "Apprendre" : "Réciter");
        bt.onclick = e => { e.stopPropagation(); startHifz(u.id, u.status === "queue" || u.status === "learn" ? "nouveau" : u.status); };
        r.appendChild(bt); d.appendChild(r);
      });
      const rm = el("button", "btn ghost", "Retirer cette sourate du programme");
      rm.onclick = () => { if (!confirm(`Retirer ${surName(s)} du programme ? Ton journal est conservé.`)) return; const hh = hz(); Object.keys(hh.units).forEach(k => { if (hh.units[k].s === s) delete hh.units[k]; }); saveHz(hh); renderHifz(); };
      d.appendChild(rm);
      list.appendChild(d);
    });
    v.appendChild(list);
  }

  v.appendChild(el("h3", "sub-h", "Journal"));
  v.appendChild(heat(h));
  const jl = el("div", "h-journal");
  const recent = h.log.slice(-60).reverse();
  if (!recent.length) jl.appendChild(el("p", "empty", "Ton activité apparaîtra ici après ta première séance."));
  let lastDay = "";
  recent.forEach(e => {
    const dd = dstr(e.t);
    if (dd !== lastDay) { jl.appendChild(el("div", "h-day", fmtDay(dd, true))); lastDay = dd; }
    const r = el("div", "h-entry");
    const lbl = { nouveau: "Nouveau", sabqi: "Révision récente", manzil: "Révision ancienne", libre: "Récitation libre" }[e.mode] || e.mode;
    r.appendChild(el("span", "h-dot m-" + e.mode));
    const c = el("span", "h-e-main"); c.appendChild(el("b", null, `${lbl} · ${surName(e.s)} ${e.a === e.b ? e.a : e.a + "–" + e.b}`));
    const bits = [`${Math.max(1, Math.round(e.min || 0))} min`];
    if (e.hints != null) bits.push(e.hints ? `${e.hints} indice${e.hints > 1 ? "s" : ""}` : "sans indice");
    if (e.madd) bits.push(`${e.madd} madd à corriger`);
    if (e.diff) bits.push(`${e.diff} passage${e.diff > 1 ? "s" : ""} hésitant${e.diff > 1 ? "s" : ""}`);
    if (e.g != null) bits.push(GRADES[e.g][0]);
    c.appendChild(el("span", "h-sub", bits.join(" · "))); r.appendChild(c);
    jl.appendChild(r);
  });
  v.appendChild(jl);

  v.appendChild(el("h3", "sub-h", "La méthode"));
  const m = el("details", "h-method"); m.appendChild(el("summary", null, "Comment Rihal t'aide à mémoriser"));
  [
    ["Chaque jour, trois parts (méthode des écoles coraniques)", "1. Nouveau (sabaq) : une petite portion, souvent une page ou une sourate courte. 2. Révision récente (sabqi) : ce que tu as appris ces derniers jours. 3. Révision ancienne (manzil) : tout le reste, en boucle. La révision passe avant l'ajout : si elle prend du retard, Rihal met le nouveau en pause."],
    ["Écouter avant de réciter", "On apprend d'abord à l'oreille, auprès d'un récitateur fiable (c'est l'idée du talaqqi). Écoute la portion au moins 3 fois en suivant le texte des yeux."],
    ["Répéter jusqu'à une lecture sans faute", "Récite avec le texte jusqu'à obtenir une lecture propre : Rihal vérifie tes madds à chaque passage. La répétition fixe la portion, le tajwid correct dès le début évite d'apprendre une erreur."],
    ["Réciter de mémoire (rappel actif)", "Le texte se cache. Le mot n'apparaît que quand tu l'as dit. Bloqué ? Touche le mot caché : c'est un indice, compté dans le bilan. Chercher dans sa mémoire, même avec effort, ancre bien mieux que relire (c'est l'effet de test, très utilisé en médecine)."],
    ["Relier les portions (rabt)", "Pour une nouvelle portion, la récitation de mémoire reprend le dernier verset de la portion précédente, pour que les pages s'enchaînent."],
    ["Comprendre avant d'apprendre", "Pour chaque nouvelle portion, Rihal te montre d'abord le sens de chaque verset en français, et le mot à mot. Savoir ce que tu dis relie les mots entre eux : l'ordre des mots devient logique, et la récitation tient mieux."],
    ["Revoir au bon moment (répétition espacée FSRS)", "Après chaque récitation, dis comment ça s'est passé. Rihal utilise FSRS, l'algorithme d'Anki : chaque portion a sa difficulté et sa « stabilité », et revient juste avant que tu risques de l'oublier (environ 90 % de chances de t'en souvenir). Les premiers jours, elle revient souvent (1, 2, 4, 7 jours) ; ensuite de plus en plus espacée, sans jamais dépasser 2 mois. Une portion oubliée revient le lendemain, et les versets où tu as hésité sont signalés à la révision suivante."],
    ["Conseils des maîtres", "Toujours le même mushaf (la mémoire visuelle de la page aide), un moment fixe (beaucoup conseillent après Fajr), réciter ce qu'on a appris dans ses prières, comprendre le sens des versets, et faire vérifier sa récitation par un professeur quand c'est possible."]
  ].forEach(([a, b]) => { m.appendChild(el("b", "h-m-t", a)); m.appendChild(el("p", "h-m-p", b)); });
  v.appendChild(m);

  v.appendChild(el("h3", "sub-h", "Sauvegarde"));
  const sv = el("div", "settings");
  sv.appendChild(el("p", "h-note", "Ton programme est enregistré sur cet appareil seulement. Exporte-le de temps en temps pour ne pas le perdre, ou pour le transférer sur un autre appareil."));
  const sa = el("div", "acts");
  const ex = el("button", "btn", "Exporter"), im = el("button", "btn", "Importer");
  const fi = el("input"); fi.type = "file"; fi.accept = "application/json,.json"; fi.hidden = true;
  ex.onclick = () => { const blob = new Blob([JSON.stringify({ app: "rihal", v: 1, hifz: hz() })], { type: "application/json" }); const a = el("a"); a.href = URL.createObjectURL(blob); a.download = `rihal-hifz-${dstr()}.json`; document.body.appendChild(a); a.click(); a.remove(); };
  im.onclick = () => fi.click();
  fi.onchange = async () => {
    const f = fi.files[0]; if (!f) return;
    try { const j = JSON.parse(await f.text()); const d = j.hifz || j; if (!d.units || !d.log) throw 0; if (!confirm("Remplacer ton programme actuel par cette sauvegarde ?")) return; saveHz(d); renderHifz(); }
    catch (_) { alertMsg(sv, "Ce fichier n'est pas une sauvegarde Rihal."); }
  };
  sa.appendChild(ex); sa.appendChild(im); sv.appendChild(sa); sv.appendChild(fi);
  v.appendChild(sv);
}
function alertMsg(box, t) { const p = el("p", "h-tip warn", t); box.appendChild(p); setTimeout(() => p.remove(), 5000); }
function fmtDay(d, long) {
  const t = dstr(), diff = dnum(d) - dnum(t);
  if (diff === 0) return "aujourd'hui"; if (diff === 1) return "demain"; if (diff === -1) return "hier";
  const dt = new Date(d.replace(/-/g, "/"));
  return dt.toLocaleDateString("fr-FR", long ? { weekday: "long", day: "numeric", month: "long" } : { day: "numeric", month: "short" });
}

function startHifz(id, mode) {
  const h = hz(), u = h.units[id]; if (!u) return;
  const isNew = mode === "nouveau";
  let link = u.a;
  if (isNew) {
    const prev = Object.values(h.units).filter(x => x.s === u.s && x.b === u.a - 1 && (x.status === "sabqi" || x.status === "manzil"))[0];
    if (prev) link = u.a - 1;
  }
  pendingH = { id, s: u.s, mode, weak: u.weak || [], from: u.a - 1, to: u.b - 1, link: link - 1, step: isNew ? -1 : 2, listens: 0, passes: 0, clean: 0, hints: new Set(), t0: Date.now() };
  if (location.hash === "#s" + u.s) openSurah(u.s); else location.hash = "s" + u.s;
}

const STEPS_NEW = ["Comprendre", "Écouter", "Répéter", "De mémoire"];
function hifzBar() {
  const b = $("hifzBar"); b.classList.toggle("lv", !!(H && H.mode === "verset"));
  if (!H) { b.hidden = true; $("pages").classList.remove("masked"); return; }
  if (H.mode === "verset") { learnBar(); return; }
  b.hidden = false; b.textContent = "";
  const top = el("div", "hb-top");
  top.appendChild(el("b", null, `${H.mode === "nouveau" ? "Nouveau" : H.mode === "sabqi" ? "Révision récente" : "Révision ancienne"} · v. ${H.from + 1}–${H.to + 1}`));
  if (H.mode === "nouveau") { const st = el("div", "hb-steps"); STEPS_NEW.forEach((s, i) => { const k = i - 1; st.appendChild(el("span", "hb-step" + (k === H.step ? " on" : k < H.step ? " done" : ""), `${i + 1}. ${s}`)); }); top.appendChild(st); }
  b.appendChild(top);
  const weak = H.weak && H.weak.length ? ` Versets fragiles la dernière fois : ${H.weak.join(", ")}.` : "";
  const txt = H.step === -1 ? "Avant d'apprendre, comprends ce que tu vas réciter : lis le sens de chaque verset, puis touche les mots arabes pour voir ce qu'ils veulent dire. Le sens aide beaucoup à retenir l'ordre des mots."
    : H.step === 0 ? `Touche « Écouter » et suis le texte des yeux. Écoute au moins 3 fois (${H.listens}/3).`
    : H.step === 1 ? `Récite avec le texte sous les yeux. Objectif : une lecture sans faute (${H.passes} lecture${H.passes > 1 ? "s" : ""}, ${H.clean} sans faute).`
    : `Texte caché : récite de mémoire${H.link < H.from ? `, en commençant par le verset ${H.link + 1} pour relier à la portion d'avant` : ""}. Bloqué ? Touche le mot caché pour le voir.${weak}`;
  b.appendChild(el("p", "hb-text", txt));
  if (H.step === -1) b.appendChild(meaningList(H.from, H.to));
  const acts = el("div", "acts");
  if (H.mode === "nouveau" && H.step > -1) { const p = el("button", "btn", "← Étape précédente"); p.onclick = () => setHStep(H.step - 1); acts.appendChild(p); }
  if (H.step < 2) { const n = el("button", "btn primary", H.step === -1 ? "J'ai compris → Écouter" : H.step === 0 ? "J'ai écouté → Répéter" : "Je suis prêt → De mémoire"); n.onclick = () => setHStep(H.step + 1); acts.appendChild(n); }
  else {
    const pk = el("button", "btn", "Tout montrer un instant"); pk.onclick = () => { $("pages").classList.remove("masked"); H.peeked = true; setTimeout(() => { if (H && H.step === 2) $("pages").classList.add("masked"); }, 2500); }; acts.appendChild(pk);
    const sn = el("button", "btn", "Revoir le sens"); sn.onclick = () => openMeaning(cur); acts.appendChild(sn);
  }
  b.appendChild(acts);
  $("pages").classList.toggle("masked", H.step === 2);
  markWeak();
}
function markWeak() {
  wordEls.forEach(ws => ws.forEach(w => w.classList.remove("weak")));
  (veEls || []).forEach(v => v && v.classList.remove("weak"));
  if (!H || H.step !== 2 || !H.weak) return;
  H.weak.forEach(n => { const vi = S.v.findIndex(V => V.n === n); if (vi >= 0 && veEls[vi]) veEls[vi].classList.add("weak"); });
}
function setHStep(n) {
  if (!H) return; stopAll();
  H.step = n; H.hints = new Set(); resetRange(); clearLight(); hifzBar();
  selectVerse(n === 2 ? H.link : H.from, n !== -1);
  setStatus(n === -1 ? "Lis le sens des versets, puis passe à l'écoute." : n === 0 ? "Touche « Écouter »." : "Touche le micro quand tu es prêt.");
}
function inRange(vi) { return H && vi >= Math.min(H.link, H.from) && vi <= H.to; }
function markRange() {
  wordEls.forEach((ws, vi) => ws.forEach(w => w.classList.toggle("out", !!H && !inRange(vi))));
  veEls.forEach((v, vi) => v && v.classList.toggle("out", !!H && !inRange(vi)));
}
function resetRange() {
  if (!H) return;
  for (let vi = Math.min(H.link, H.from); vi <= H.to; vi++) {
    results[vi] = null; usrBufs[vi] = null; delete live[vi];
    delete asrDiag[vi]; // (l'avis de la reconnaissance sur une récitation d'avant ne doit pas juger la nouvelle)
    (wordEls[vi] || []).forEach(w => { w.classList.remove("k-court", "k-long", "k-diff", "peek", "live"); const s = w.querySelector("sup"); if (s) s.remove(); });
    if (veEls[vi]) veEls[vi].classList.remove("st-ok", "st-warn");
  }
  updateProg();
}
function rangeStats() {
  let madd = 0, diff = 0, done = 0, n = 0;
  for (let vi = Math.min(H.link, H.from); vi <= H.to; vi++) { n++; const r = results[vi]; if (!r || r.stub && !r.items.length) continue; if (!r.stub) done++; r.items.forEach(it => { if (isCont(it)) return; if (isMemo(it)) diff++; else if (isBad(it)) madd++; }); }
  return { madd, diff, done, n };
}
// versets où il a eu besoin d'un indice ou a hésité : on les lui signale à la prochaine révision
function weakVerses() {
  const set = new Set();
  H.hints.forEach(k => { const vi = +k.split(":")[0]; if (S.v[vi]) set.add(S.v[vi].n); });
  for (let vi = Math.min(H.link, H.from); vi <= H.to; vi++) { const r = results[vi]; if (r && r.items.some(isMemo)) set.add(S.v[vi].n); }
  return [...set].sort((a, b) => a - b);
}
function logEntry(e) { const h = hz(); h.log.push({ t: Date.now(), ...e }); saveHz(h); }

function hifzFinished() {
  if (!H) return;
  if (H.mode === "verset") { lvFinished(); return; }
  const r = rangeStats();
  if (H.step === 1) {
    if (!r.done) return;
    H.passes++; if (!r.madd && !r.diff && r.done === r.n) H.clean++;
    hifzBar();
    setStatus(r.madd || r.diff ? `Lecture ${H.passes} : ${r.madd + r.diff} point${r.madd + r.diff > 1 ? "s" : ""} à corriger. Regarde les mots colorés, puis recommence.` : r.done < r.n ? `Lecture ${H.passes} : ${r.done} verset${r.done > 1 ? "s" : ""} sur ${r.n}. Va jusqu'au bout de la portion.` : `Lecture ${H.passes} sans faute ✓. Encore une fois, ou passe à « De mémoire ».`, r.madd || r.diff ? "court" : "ok");
    return;
  }
  if (H.step !== 2 || !r.done) return;
  const hints = H.hints.size + (H.peeked ? 3 : 0);
  const sug = hints >= Math.max(3, r.n) || r.done < r.n * 0.5 ? 0 : hints || r.diff ? 1 : 2;
  const h = hz(), u = h.units[H.id]; if (!u) return;
  const body = openSheet("Comment ça s'est passé ?");
  const sc = el("div", "score " + (sug >= 2 ? "good" : "warn"));
  sc.appendChild(el("div", "score-main", `${r.done}/${r.n} versets récités de mémoire`));
  const bits = [hints ? `${hints} indice${hints > 1 ? "s" : ""}` : "aucun indice", r.diff ? `${r.diff} erreur${r.diff > 1 ? "s" : ""} de mémoire (mot, passage ou verset oublié, changé ou mélangé)` : "aucune erreur de mémoire", r.madd ? `${r.madd} point${r.madd > 1 ? "s" : ""} de tajwid ou de prononciation` : "tajwid soigné"];
  sc.appendChild(el("div", "score-sub", bits.join(" · ")));
  body.appendChild(sc);
  body.appendChild(el("p", "fix", `Note ta récitation honnêtement : Rihal s'en sert pour choisir le jour de la prochaine révision. Suggestion : « ${GRADES[sug][0]} ».`));
  const g = el("div", "h-grades");
  GRADES.forEach(([lab, sub], k) => {
    const b = el("button", "h-grade g" + k + (k === sug ? " sug" : ""));
    if (u.status === "queue") u.status = "learn";
    const iv = previewIv(u, k);
    b.appendChild(el("b", null, lab)); b.appendChild(el("span", null, sub)); b.appendChild(el("em", null, iv <= 1 ? "revient demain" : `revient dans ${iv} j`));
    b.onclick = () => {
      const hh = hz(), uu = hh.units[H.id]; if (uu.status === "queue") uu.status = "learn";
      schedule(uu, k); uu.weak = weakVerses(); saveHz(hh);
      logEntry({ s: H.s, a: H.from + 1, b: H.to + 1, mode: H.mode, min: Math.min(120, (Date.now() - H.t0) / 6e4), hints, madd: r.madd, diff: r.diff, g: k });
      closeSheet(); H = null; if (S) S.t0 = 0; location.hash = "hifz";
    };
    g.appendChild(b);
  });
  body.appendChild(g);
  const again = el("button", "btn", "Recommencer de mémoire"); again.onclick = () => { closeSheet(); H.peeked = false; setHStep(2); };
  body.appendChild(again);
}

function logFree() {
  if (!S || H || calibMode || !S.t0) return;
  const done = results.map((r, i) => r && !r.stub ? i : -1).filter(i => i >= 0 && !(S.logged || new Set()).has(i));
  if (!done.length) return;
  S.logged = S.logged || new Set(); done.forEach(i => S.logged.add(i));
  let madd = 0, diff = 0; done.forEach(i => results[i].items.forEach(it => { if (isCont(it)) return; if (isMemo(it)) diff++; else if (isBad(it)) madd++; }));
  logEntry({ s: S.id, a: S.v[done[0]].n, b: S.v[done[done.length - 1]].n, mode: "libre", min: Math.min(120, (Date.now() - S.t0) / 6e4), madd, diff });
  S.t0 = Date.now();
}

/* ---------- apprendre verset par verset : répétitions adaptées à chaque verset ----------
   Plus de « 30 fois » fixe. Pour chaque verset, Rihal calcule un plan selon sa longueur, sa densité de tajwid
   (madds longs, chaddas) et les fois où tu as buté dessus :
   0. Rappel (un autre jour) : réciter de mémoire les versets appris avant, une fois sans oubli (réapprentissage espacé).
   1. Écoute et lis : texte sous les yeux, de 3 à 9 lectures (un madd raté ajoute une lecture, et on réécoute).
   2. De mémoire : il faut réussir de 3 à 7 récitations sans oubli (critère de réussite, pas un nombre fixe) ; chaque raté
      en ajoute une, après une nouvelle écoute.
   3. Enchaîne : les versets déjà appris + celui-ci, d'un seul tenant (1 ; 1-2 ; 1-2-3…), sur une page environ au plus.
   Les comptes et l'état de chaque verset restent sur l'appareil. */
const LV_DEF = { pace: 1, recs: [6, 12, 9], strict: false };
const LV_PACE = [[0.75, "Léger"], [1, "Normal"], [1.35, "Solide"]];
const LV_CHAIN_WORDS = 160, LV_CHAIN_MAX = 12; // l'enchaînement couvre une page environ ; au-delà, il glisse
let pendingL = null;
function lvGet() {
  const o = { ...LV_DEF, ...store.get("lv", {}) };
  o.s = o.s || {}; o.f = o.f || {}; o.rap = o.rap || {};
  if (!o.ok) { // ancienne version (objectif fixe) : un verset compté assez de fois est appris
    o.ok = {}; const g = o.goal || 30;
    for (const sid of Object.keys(o.s)) for (const a of Object.keys(o.s[sid])) if (o.s[sid][a] >= g) (o.ok[sid] = o.ok[sid] || {})[a] = "avant";
    store.set("lv", o);
  }
  o.recs = (o.recs || []).filter(id => RECITERS.some(r => r.id === id)); if (!o.recs.length) o.recs = [settings().rec];
  return o;
}
const lvSet = o => store.set("lv", o);
const lvCount = (s, a) => ((lvGet().s[s] || {})[a] || 0);
const lvOk = (s, a, o) => !!(((o || lvGet()).ok[s] || {})[a]);
function lvAdd(s, a, d) { const o = lvGet(); o.s[s] = o.s[s] || {}; o.s[s][a] = Math.max(0, (o.s[s][a] || 0) + d); lvSet(o); return o.s[s][a]; }
function lvFail(s, a) { const o = lvGet(); o.f[s] = o.f[s] || {}; o.f[s][a] = (o.f[s][a] || 0) + 1; lvSet(o); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const lvClamp = (x, a, b) => Math.max(a, Math.min(b, x));

// difficulté d'un verset (1 = court et simple, ~3,5 = long, dense, ou souvent raté)
function lvDiff(vi) {
  const V = S.v[vi], o = lvGet();
  const txt = V.w.map(x => x[0]).join(" "), nw = V.w.length;
  const maddL = (txt.match(/ٓ/g) || []).length;  // madds longs (signe ~ : 4 à 6 temps)
  const shadda = (txt.match(/ّ/g) || []).length;
  const fails = (o.f[S.id] || {})[V.n] || 0;
  const len = lvClamp((nw - 4) / 14, 0, 1.3);
  const tj = lvClamp((maddL + 0.25 * shadda) / (nw + 3) * 1.6, 0, 0.6);
  const pers = lvClamp(fails * 0.15, 0, 0.9);
  return { d: 1 + len + tj + pers, nw, maddL, fails };
}
function lvPlan(vi) {
  const o = lvGet(), k = o.pace || 1, x = lvDiff(vi);
  const read = lvClamp(Math.round(k * (1 + 2 * x.d)), 2, 10);   // d=1 → 3 ; d=2 → 5 ; d=3 → 7
  const mem = lvClamp(Math.round(k * (2 + x.d)), 2, 8);         // d=1 → 3 ; d=2 → 4 ; d=3 → 5
  return { ...x, read, mem, read0: read, mem0: mem };
}
// début de l'enchaînement : les versets appris juste avant (une page environ au plus)
function lvChainStart(vi) {
  const o = lvGet(), ok = o.ok[S.id] || {};
  let j = vi, words = S.v[vi].w.length;
  while (j > 0 && ok[S.v[j - 1].n] && vi - j < LV_CHAIN_MAX) {
    const w = S.v[j - 1].w.length;
    if (j < vi && words + w > LV_CHAIN_WORDS) break;
    words += w; j--;
  }
  return j;
}
// progression de chaque verset en cours (gardée sur l'appareil : on reprend là où on s'était arrêté, même après avoir quitté)
function lvSave() { const o = lvGet(); o.pp = o.pp || {}; o.pp[S.id] = o.pp[S.id] || {}; o.pp[S.id][S.v[H.from].n] = { nr: H.nr, nm: H.nm, nc: H.nc, n0: H.n0, read: H.plan.read, mem: H.plan.mem, chain: H.plan.chain, d: dstr() }; delete o.p; lvSet(o); }
// prépare le verset vi (plan, progression, rappel)
function lvSetup(vi) {
  const o = lvGet(), V = S.v[vi], today = dstr();
  H.from = H.to = vi; H.plan = lvPlan(vi); H.c0 = lvChainStart(vi);
  H.plan.chain = H.c0 < vi ? (vi - H.c0 >= 5 ? 1 : 2) : 0; H.plan.chain0 = H.plan.chain;
  H.nr = H.nm = H.nc = H.n0 = 0; H.need0 = 0; H.n = lvCount(S.id, V.n); H.phase = null; H.fb = null;
  H.listens = 0; H.hints = new Set(); H.again = false; H.againAt = null; H.free = null;
  o.cur = { s: S.id, a: V.n, t: Date.now() }; lvSet(o);
  if (lvOk(S.id, V.n, o)) { H.nr = H.plan.read; H.nm = H.plan.mem; H.nc = H.plan.chain; }
  else {
    const p = ((o.pp || {})[S.id] || {})[V.n] || (o.p && o.p.s === S.id && o.p.a === V.n ? o.p : null);
    if (p) { H.nr = p.nr || 0; H.nm = p.nm || 0; H.nc = p.nc || 0; H.n0 = p.n0 || 0; H.plan.read = Math.max(H.plan.read, p.read || 0); H.plan.mem = Math.max(H.plan.mem, p.mem || 0); H.plan.chain = Math.max(H.plan.chain, p.chain || 0); }
    // rappel : les versets d'avant ont été appris un autre jour, et on ne les a pas encore récités aujourd'hui
    const ok = o.ok[S.id] || {};
    if (H.c0 < vi && o.rap[S.id] !== today && !H.nr && !H.nm) {
      let recent = false; for (let j = H.c0; j < vi; j++) if (ok[S.v[j].n] === today) recent = true;
      if (!recent) H.need0 = 1;
    }
  }
  lvApplyPhase();
}
function lvApplyPhase() {
  const p = H.plan, was = H.phase;
  const ph = H.n0 < H.need0 ? 0 : H.nr < p.read ? 1 : H.nm < p.mem ? 2 : H.nc < p.chain ? 3 : 4;
  H.phase = ph; H.step = ph === 1 || ph === 4 ? 1 : 2;
  H.link = ph === 0 || ph === 3 ? H.c0 : H.from;
  H.chainTo = ph === 0 ? H.from - 1 : H.from;
  if (ph === 4) { const o = lvGet(); if (!lvOk(S.id, S.v[H.from].n, o)) { o.ok[S.id] = o.ok[S.id] || {}; o.ok[S.id][S.v[H.from].n] = dstr(); if (o.pp && o.pp[S.id]) delete o.pp[S.id][S.v[H.from].n]; if (o.p && o.p.s === S.id) delete o.p; lvSet(o); } }
  return was != null && was !== ph;
}
function startLearn(vi) {
  if (!S || calibMode) return;
  stopAll();
  H = { mode: "verset", s: S.id, from: vi, to: vi, link: vi, step: 1, t0: Date.now(), ri: 0, auto: false, weak: [] };
  lvSetup(vi); resetRange(); markRange(); hifzBar(); selectVerse(H.link, true);
  $("learnBtn").classList.add("on");
  setStatus(H.phase === 4 ? `Verset ${S.v[vi].n} déjà appris ✓. Tu peux le réviser ou passer au suivant.` : lvStartMsg());
}
function lvStartMsg() {
  const p = H.plan;
  if (H.phase === 0) return `D'abord un rappel : récite de mémoire les versets ${S.v[H.c0].n} à ${S.v[H.from - 1].n}, appris un autre jour.`;
  return `Verset ${S.v[H.from].n} (${p.nw} mots${p.maddL ? `, ${p.maddL} madd${p.maddL > 1 ? "s" : ""} long${p.maddL > 1 ? "s" : ""}` : ""}) : ${p.read} lectures, puis ${p.mem} réussies de mémoire${p.chain ? `, puis enchaîner` : ""}.`;
}
function lvExit() {
  stopAll(); const vi = H ? H.from : cur;
  { const o = lvGet(); if (o.cur) { o.cur.off = true; lvSet(o); } } // « Terminer » : on ne relance pas le mode tout seul (la reprise reste proposée)
  H = null; resetRange(); markRange(); hifzBar(); $("pages").classList.remove("masked"); $("learnBtn").classList.remove("on");
  for (let i = 0; i < results.length; i++) if (results[i]) markVerse(i);
  selectVerse(vi, false); setStatus("Touche le micro et récite : Rihal reconnaît le verset tout seul.");
}
function lvGoto(vi, keepAuto) {
  if (!H || vi < 0 || vi >= S.v.length) return;
  stopAll(); if (!keepAuto) H.auto = false;
  resetRange(); lvSetup(vi); resetRange(); markRange(); hifzBar(); selectVerse(H.link, true);
  setStatus(H.phase === 4 ? `Verset ${S.v[vi].n} déjà appris ✓.` : lvStartMsg());
}
// « je connais déjà les versets 1 à k » : ils comptent comme appris (pour l'enchaînement et le rappel)
function lvKnow(sid, k) {
  const o = lvGet(); o.ok[sid] = o.ok[sid] || {};
  for (let a = 1; a <= k; a++) if (!o.ok[sid][a]) o.ok[sid][a] = "avant";
  lvSet(o);
}
const lvKnownPrefix = sid => { const m = lvGet().ok[sid] || {}, n = COUNTS[sid - 1] || 1; let k = 0; while (k < n && m[k + 1]) k++; return k; };
function lvWhere(sid) {
  const n = COUNTS[sid - 1] || 1, body = openSheet(`${surName(sid)} : où t'en es ?`);
  body.appendChild(el("p", "h-note", "Si tu connais déjà le début de la sourate, dis-le : Rihal commence après, et les versets que tu connais servent pour l'enchaînement et le rappel."));
  const lab = el("label", "field"); lab.appendChild(el("span", null, "Je connais déjà"));
  const sel = el("select"); const op0 = el("option", null, "Rien, je commence au verset 1"); op0.value = 0; sel.appendChild(op0);
  for (let a = 1; a < n; a++) { const op = el("option", null, a === 1 ? "Le verset 1" : `Les versets 1 à ${a}`); op.value = a; sel.appendChild(op); }
  sel.value = Math.min(n - 1, lvKnownPrefix(sid)); lab.appendChild(sel); body.appendChild(lab);
  const go = el("button", "btn primary"); const upd = () => { go.textContent = `Commencer au verset ${+sel.value + 1}`; }; sel.onchange = upd; upd();
  go.onclick = () => { const k = +sel.value; if (k) lvKnow(sid, k); closeSheet(); if (H && H.mode === "verset" && S && S.id === sid) lvGoto(k); else lvGo(sid, k + 1); };
  body.appendChild(go);
}
function lvNextRec() { const o = lvGet(); const r = o.recs[(H.ri || 0) % o.recs.length]; H.ri = (H.ri || 0) + 1; return r; }
function lvTip() {
  const V = S.v[H.from];
  if (H.free) return `De mémoire : du verset ${S.v[H.free.a].n} au verset ${S.v[H.free.b].n}, d'un seul tenant.`;
  if (H.phase === 4) return `Verset ${V.n} appris ✓ (${H.n} récitations). Passe au suivant : l'enchaînement reprendra tout ce que tu as appris.`;
  if (H.phase === 0) return "Rappel : réciter de mémoire ce que tu as appris un autre jour, avant d'ajouter du nouveau. C'est ce qui ancre le plus.";
  if (H.phase === 1) return "Écoute, puis récite avec le texte sous les yeux. Regarde bien les madds en couleur : un madd raté ajoute une lecture.";
  if (H.phase === 2) return "Texte caché : récite de mémoire. Il faut réussir sans oubli ; un raté en ajoute une, après une nouvelle écoute. Bloqué ? Touche un mot caché (cette fois-là ne compte pas).";
  return `Enchaîne de mémoire du verset ${S.v[H.c0].n} au ${V.n}, d'un seul tenant : c'est comme ça que les versets se relient.`;
}
const lvDots = (n, of) => "●".repeat(Math.min(n, of)) + "○".repeat(Math.max(0, of - n));
function learnBar() {
  const b = $("hifzBar"); b.hidden = false; b.textContent = ""; b.classList.add("lv");
  const V = S.v[H.from], o = lvGet(), p = H.plan;
  const top = el("div", "hb-top");
  top.appendChild(el("b", null, `Apprendre · verset ${V.n}`));
  const x = el("button", "lv-x", "Terminer"); x.onclick = lvExit; top.appendChild(x);
  b.appendChild(top);
  const pr = el("div", "lv-prog");
  const tot = H.need0 + p.read + p.mem + p.chain, done = Math.min(H.n0, H.need0) + Math.min(H.nr, p.read) + Math.min(H.nm, p.mem) + Math.min(H.nc, p.chain);
  const rg = el("button", "lv-ring" + (H.phase === 4 ? " full" : "")); rg.style.setProperty("--p", Math.min(100, Math.round(100 * done / Math.max(1, tot))));
  rg.appendChild(el("b", null, String(done))); rg.appendChild(el("span", null, "/ " + tot)); rg.title = "Compter une récitation réussie faite sans le micro";
  rg.onclick = () => { if (H.phase < 4 && confirm("Compter une récitation réussie faite sans le micro ?")) lvSuccess(true); };
  pr.appendChild(rg);
  const ph = el("div", "lv-phases");
  const rows = [];
  if (H.need0) rows.push([0, "Rappel", `v. ${S.v[H.c0].n}–${S.v[H.from - 1].n} de mémoire`, H.n0, H.need0]);
  rows.push([1, "Écoute et lis", "texte sous les yeux", H.nr, p.read]);
  rows.push([2, "De mémoire", "réussies sans oubli", H.nm, p.mem]);
  if (p.chain) rows.push([3, "Enchaîne", `v. ${S.v[H.c0].n}–${V.n} d'un seul tenant`, H.nc, p.chain]);
  rows.forEach(([k, t, sub, n, of]) => {
    const d = el("div", "lv-ph" + (H.phase > k ? " done" : H.phase === k ? " on" : ""));
    const hb = el("b", null, t + " "); hb.appendChild(el("span", "lv-dots", lvDots(n, of))); d.appendChild(hb);
    d.appendChild(el("span", null, sub)); ph.appendChild(d);
  });
  pr.appendChild(ph); b.appendChild(pr);
  // pourquoi ce nombre
  const lvl = p.d < 1.6 ? "court et simple" : p.d < 2.3 ? "moyen" : "difficile";
  const why = [`${p.nw} mots`]; if (p.maddL) why.push(`${p.maddL} madd${p.maddL > 1 ? "s" : ""} long${p.maddL > 1 ? "s" : ""}`); if (p.fails) why.push(`raté ${p.fails} fois avant`);
  const extra = (p.read - p.read0) + (p.mem - p.mem0) + (p.chain - p.chain0);
  b.appendChild(el("p", "lv-why", `Verset ${lvl} (${why.join(", ")})${extra > 0 ? ` · +${extra} pour les fautes d'aujourd'hui` : ""}`));
  // la correction de la dernière récitation, bien visible
  lvFeedback(b);
  // le sens : traduction du verset et mot à mot (seulement quand le texte est visible)
  if (H.step === 1 && !H.free) {
    const sn = el("div", "lv-sense"), fr = el("p", "lv-fr", "…"); sn.appendChild(fr);
    loadFr(+V.k.slice(0, 3)).then(d => { const t = d && d.find(z => z.n === V.n); fr.textContent = t ? "« " + frText(t.t) + " »" : ""; });
    sn.appendChild(wordChips(V, H.from));
    b.appendChild(sn);
  }
  // récitateurs (ceux choisis passent à tour de rôle)
  const rc = el("div", "lv-recs"); rc.appendChild(el("span", "lv-l", "Écouter :"));
  RECITERS.forEach(r => {
    const c = el("button", "chip" + (o.recs.includes(r.id) ? " on" : ""), r.short);
    c.onclick = () => { const q = lvGet(); q.recs = q.recs.includes(r.id) ? q.recs.filter(z => z !== r.id) : [...q.recs, r.id]; if (!q.recs.length) q.recs = [r.id]; lvSet(q); learnBar(); };
    rc.appendChild(c);
  });
  b.appendChild(rc);
  const acts = el("div", "acts");
  if (H.phase === 4) {
    const nx = el("button", "btn primary", H.from < S.v.length - 1 ? `Verset ${S.v[H.from + 1].n} ›` : "Sourate finie ✓"); nx.disabled = H.from >= S.v.length - 1; nx.onclick = () => lvGoto(H.from + 1); acts.appendChild(nx);
    const c0 = lvChainStart(H.from);
    if (c0 < H.from) { const ch = el("button", "btn", `Tout réciter (v. ${S.v[c0].n}–${V.n})`); ch.onclick = () => lvChain(c0); acts.appendChild(ch); }
    const more = el("button", "btn", "Réviser"); more.onclick = () => { H.plan.mem = H.nm + 2; H.plan.chain = H.nc + (H.c0 < H.from ? 1 : 0); lvApplyPhase(); resetRange(); markRange(); learnBar(); }; acts.appendChild(more);
  } else {
    const auto = el("button", "btn primary", H.auto ? "⏸ Pause" : "▶ Enchaîner"); auto.onclick = () => H.auto ? lvPause() : lvLoop(); acts.appendChild(auto);
    const lis = el("button", "btn", "Écouter"); lis.onclick = () => { H.auto = false; playFrom(H.link, { rec: lvNextRec(), to: H.chainTo }); }; acts.appendChild(lis);
    if (H.from > 0 && !lvOk(S.id, S.v[H.from - 1].n, o) && H.phase === 1 && !H.nr) { const kn = el("button", "btn", `Je connais déjà v. 1–${S.v[H.from - 1].n}`); kn.onclick = () => { lvKnow(S.id, S.v[H.from - 1].n); lvGoto(H.from); setStatus(`Noté : versets 1 à ${S.v[H.from - 1].n} déjà connus ✓. ${lvStartMsg()}`, "ok"); }; acts.appendChild(kn); }
    if (H.phase === 0) { const sk = el("button", "btn", "Passer le rappel"); sk.onclick = () => { H.need0 = 0; lvApplyPhase(); resetRange(); markRange(); learnBar(); setStatus(lvStartMsg()); }; acts.appendChild(sk); }
    const pv = el("button", "btn", "‹"); pv.title = "Verset précédent"; pv.disabled = H.from === 0; pv.onclick = () => lvGoto(H.from - 1);
    const nx = el("button", "btn", "›"); nx.title = "Verset suivant"; nx.disabled = H.from >= S.v.length - 1; nx.onclick = () => lvGoto(H.from + 1);
    acts.append(pv, nx);
  }
  b.appendChild(acts);
  b.appendChild(el("p", "hb-text", lvTip()));
  // réglages : rythme, exigence
  const set = el("details", "lv-set"); set.appendChild(el("summary", null, `Rythme ${(LV_PACE.find(z => z[0] === o.pace) || LV_PACE[1])[1].toLowerCase()}${o.strict ? " · exigeant" : ""} · comment c'est calculé`));
  const sg = el("div", "seg");
  LV_PACE.forEach(([k, lab]) => { const bt = el("button", k === o.pace ? "on" : null, lab); bt.onclick = () => { const q = lvGet(); q.pace = k; lvSet(q); const keep = { nr: H.nr, nm: H.nm, nc: H.nc }; const np = lvPlan(H.from); np.chain = H.plan.chain; np.chain0 = H.plan.chain0; H.plan = np; Object.assign(H, keep); lvApplyPhase(); markRange(); learnBar(); }; sg.appendChild(bt); });
  set.appendChild(sg);
  set.appendChild(el("p", "lv-how", "Le nombre de répétitions dépend du verset : sa longueur, ses madds longs et chaddas, et les fois où tu as buté dessus. De mémoire, ce n'est pas un nombre de répétitions qu'il faut atteindre mais un nombre de récitations réussies : chaque raté en ajoute une. Ensuite tu enchaînes avec les versets déjà appris (1, puis 1-2, puis 1-2-3…), et un autre jour tu commences par les réciter de mémoire avant d'en apprendre un nouveau. En mode apprentissage, la durée des madds est jugée plus finement qu'en récitation libre."));
  const lab = el("label", "lv-strict"); const cb = el("input"); cb.type = "checkbox"; cb.checked = !!o.strict; cb.onchange = () => { const q = lvGet(); q.strict = cb.checked; lvSet(q); learnBar(); };
  lab.append(cb, document.createTextNode(" Exigeant : ne compter que les récitations sans aucune faute (tajwid et prononciation compris)")); set.appendChild(lab);
  const wh = el("button", "btn", "Où j'en suis dans cette sourate…"); wh.onclick = () => lvWhere(S.id); set.appendChild(wh);
  b.appendChild(set);
  $("pages").classList.toggle("masked", H.step === 2);
}
// « À corriger » : les fautes de la dernière récitation, en gros, avec l'écoute récitateur puis toi
// (copie prise au moment du jugement : le passage à l'étape suivante efface les marques du texte)
function lvSnap(a, b) { const list = []; for (let vi = a; vi <= b; vi++) { const r = results[vi]; if (r) r.items.filter(it => isBad(it) && !isCont(it)).forEach(it => list.push({ vi, it, r })); } return { a, b, list }; }
function lvFeedback(b) {
  const fb = H.fb; if (!fb || !fb.list.length) return;
  const list = fb.list;
  const box = el("div", "lv-fb");
  const hd = el("div", "lv-fb-hd"); hd.appendChild(el("b", "lv-fb-h", `À corriger (${list.length})`));
  if (H.undo) { const u = el("button", "lv-fb-undo", "J'avais bien dit ✓ compte-la"); u.title = "Rihal s'est trompé : la récitation compte"; u.onclick = lvUndo; hd.appendChild(u); }
  box.appendChild(hd);
  list.slice(0, 4).forEach(({ vi, it, r }) => {
    const row = el("div", "lv-fb-r c-" + catOf(it));
    const w = el("bdi", "lv-fb-w", wordText(vi, it.w)); w.dir = "rtl";
    const unsure = isMemo(it) && !lvMemoSure(it);
    const t = el("div", "lv-fb-t"); t.appendChild(el("b", null, (unsure ? "À vérifier · " : "") + headline(it) + (fb.b > fb.a ? ` · v. ${S.v[vi].n}` : ""))); t.appendChild(el("span", null, unsure ? "Pas sûr que ce soit un oubli (une lettre proche ou une voyelle) : réécoute-toi, la récitation compte." : verdictLine(it)));
    row.append(w, t);
    const madd = !it.asr && it.kind !== "diff" && r.refBuf && r.usrBuf;
    const bt = el("button", "lv-fb-play", madd ? "▶" : "›"); bt.title = madd ? "Écouter : le récitateur, puis toi" : "Voir le détail";
    const detail = () => { if (results[vi] === r) openWord(vi, it.w); else { const body = openSheet(`Verset ${S.v[vi].n}`); body.appendChild(card(vi, it, 1, r)); } };
    bt.onclick = e => { e.stopPropagation(); if (madd) playBoth(it, r); else detail(); };
    row.onclick = detail;
    row.appendChild(bt); box.appendChild(row);
  });
  if (list.length > 4) { const m = el("button", "lerr more", `+${list.length - 4} · tout voir`); m.onclick = () => openVerse(list[4].vi); box.appendChild(m); }
  b.appendChild(box);
}
// « J'avais bien dit » : la récitation refusée pour un oubli compte quand même (fausse alerte) ; on garde une trace
function lvUndo() {
  const u = H.undo; if (!u) return;
  H.undo = null;
  const o = lvGet(); o.f[S.id] = o.f[S.id] || {};
  u.verses.forEach(a => { o.f[S.id][a] = Math.max(0, (o.f[S.id][a] || 0) - 1); });
  o.fp = (o.fp || 0) + 1; lvSet(o);
  if (u.mem) H.plan.mem--; if (u.chain) H.plan.chain--;
  H.again = false; H.againAt = null;
  if (H.fb) H.fb.list = H.fb.list.filter(x => !isMemo(x.it));
  const ch = lvSuccess(true);
  setStatus(ch ? lvPhaseMsg() : "Compté ✓ (fausse alerte notée)", "ok");
}
function lvChain(c0) {
  stopAll(); H.free = { a: c0, b: H.from }; H.link = c0; H.chainTo = H.from; H.step = 2; resetRange(); markRange(); $("pages").classList.add("masked"); learnBar();
  setStatus(`De mémoire : récite du verset ${S.v[c0].n} au verset ${S.v[H.from].n}, d'un seul tenant.`, "ok");
  H.repT0 = Date.now(); H.hints = new Set(); H.peeked = false; cur = c0; startRec();
}
// une récitation réussie dans la phase en cours
function lvSuccess(manual) {
  const ph = H.phase, sid = S.id;
  if (ph === 0) { H.n0++; const o = lvGet(); o.rap[sid] = dstr(); lvSet(o); for (let vi = H.c0; vi < H.from; vi++) lvAdd(sid, S.v[vi].n, 1); }
  else if (ph === 3) { H.nc++; for (let vi = H.c0; vi <= H.from; vi++) H.n = lvAdd(sid, S.v[vi].n, 1); const o = lvGet(); o.rap[sid] = dstr(); lvSet(o); }
  else { if (ph === 1) H.nr++; else H.nm++; H.n = lvAdd(sid, S.v[H.from].n, 1); }
  const ch = lvApplyPhase();
  if (H.phase < 4) lvSave();
  if (ch) { resetRange(); markRange(); }
  if (manual) { learnBar(); setStatus(ch ? lvPhaseMsg() : "Compté ✓", "ok"); }
  return ch;
}
function lvPhaseMsg() {
  return H.phase === 1 ? `Rappel réussi ✓ — maintenant le verset ${S.v[H.from].n} : écoute, puis lis.`
    : H.phase === 2 ? "Lectures faites ✓ — maintenant de mémoire : le texte est caché."
    : H.phase === 3 ? `Appris de mémoire ✓ — maintenant enchaîne du verset ${S.v[H.c0].n} au ${S.v[H.from].n}.`
    : `Verset ${S.v[H.from].n} appris ✓`;
}
function lvPause() { if (!H) return; H.auto = false; stopAll(); learnBar(); setStatus("En pause. « Enchaîner » pour reprendre."); }
// micro touché pendant l'apprentissage : une seule récitation, jugée comme avec « Enchaîner » (la boucle ne repart pas)
function lvManual() { if (!H || H.mode !== "verset" || rec) return; H.auto = false; learnBar(); lvRep(); }
// une récitation (le micro s'ouvre, Rihal suit le verset et s'arrête à la fin) ; résout { counted } ou null
function lvRep() {
  return new Promise(async res => {
    const my = H; H.wait = res; H.repT0 = Date.now(); H.hints = new Set(); H.peeked = false; cur = H.link;
    await startRec();
    if (!rec) { if (H === my) H.wait = null; res(null); return; }
    setStatus(H.phase === 1 ? `À toi : récite le verset ${S.v[H.from].n}.` : H.link < H.chainTo ? `De mémoire : du verset ${S.v[H.link].n} au ${S.v[H.chainTo].n}.` : `De mémoire : verset ${S.v[H.from].n}.`);
    // il a fini de parler (3 s de silence après sa voix) : la récitation est finie, même si le suivi n'a pas vu la fin ;
    // personne ne récite : pause au bout de 15 s
    const t0p = performance.now();
    const wd = setInterval(() => {
      if (H !== my || !rec) { clearInterval(wd); return; }
      const heard = AL.voiceAt > t0p, quiet = performance.now() - AL.voiceAt;
      if (heard && quiet > (H.step === 2 ? 6000 : 3000)) { clearInterval(wd); stopRec(); } // (de mémoire : le temps de chercher)
      else if (!heard && performance.now() - t0p > 15000) { clearInterval(wd); H.auto = false; stopRec(); setStatus("Je ne t'entends pas : pause. « Enchaîner » pour reprendre."); }
    }, 500);
  });
}
async function lvLoop() {
  if (!H || H.mode !== "verset") return;
  const my = H; H.auto = true; H.free = null; learnBar();
  while (H === my && H.auto) {
    if (H.phase === 4) {
      // verset appris : on passe tout seul au suivant
      if (H.from >= S.v.length - 1) { setStatus("Sourate apprise jusqu'au bout ✓", "ok"); break; }
      await sleep(1500); if (H !== my || !H.auto) break;
      lvGoto(H.from + 1, true); if (H.phase === 4) continue;
    }
    if (H.phase === 1 || H.again) {
      const [a, z] = H.againAt || [H.link, H.chainTo];
      H.again = false; H.againAt = null;
      const ok = await playFrom(a, { rec: lvNextRec(), to: z });
      if (!ok || H !== my || !H.auto) break;
      await sleep(350);
    }
    const r = await lvRep();
    if (!r || H !== my || !H.auto) break;
    await sleep(!r.counted ? 4000 : r.fix ? 2600 : 900); // (le temps de lire la correction, ou de dire « j'avais bien dit »)
  }
  if (H === my) { H.auto = false; learnBar(); }
}
// fin d'une récitation : on attend le jugement de la reconnaissance sur ces versets, puis on compte
function lvFinished() {
  const my = H, t0 = H.repT0 || 0, g = recGen;
  const vs = []; for (let vi = Math.min(H.link, H.from); vi <= H.chainTo; vi++) vs.push(vi);
  let n = 0;
  const wait = () => {
    if (H !== my) return;
    // la reconnaissance a fini d'écouter cette récitation : tout ce qu'elle avait à en dire est arrivé, inutile d'attendre
    const over = AS.ended === g;
    const pending = asrReady() && !over && vs.some(vi => !(asrDiag[vi] && asrDiag[vi].t > t0));
    if (pending && n++ < 60) { setTimeout(wait, 200); return; } // (jusqu'à 12 s : sans son avis, le suivi au son seul se trompe plus souvent)
    lvEvaluate();
  };
  wait();
}
/* Faux « mot oublié » : en apprentissage, une récitation n'est refusée que si l'erreur de mémoire est sûre.
   Sûr : mot oublié ou ajouté, début ou fin oubliés, ordre, passage d'un verset qui ressemble, un mot changé en un autre
   (y compris le début du verset : « innalladhîna » au lieu de « walladhîna »).
   Pas sûr (montré « à vérifier », mais la récitation compte) : une seule lettre proche à l'oreille (ق/ك, ع/ء, ح/ه, ص/س…)
   ou seulement une voyelle, et l'alerte du seul suivi au son quand la reconnaissance n'a rien trouvé à redire. */
const LV_STRONG = new Set(["oubli", "ajout", "ordre", "debut-oublie", "fin", "fin-oubliee", "mutashabih", "glisse", "verset-saute"]);
const LV_CLOSE = ["قك", "عءأإآؤئ", "حه", "صس", "ضدظ", "طت", "ظذز", "ثسذ", "غخ", "زس"].map(g => new Set(g));
const lvLet = x => (x || "").replace(/[أإآؤئ]/g, "ء").replace(/[^\u0621-\u064A]/g, "").replace(/ى/g, "ي").replace(/ة/g, "ت");
function lvSoundSlip(ch) { // le « mot changé » n'est qu'une lettre proche ou une voyelle
  const H2 = (ch.heard || "").split(" … "), E2 = (ch.expected || "").split(" … ");
  if (!H2.length || H2.length !== E2.length) return false;
  return H2.every((h, i) => { const a = lvLet(h), b = lvLet(E2[i]); return a === b || (a.length === 1 && b.length === 1 && LV_CLOSE.some(g => g.has(a) && g.has(b))); });
}
function lvMemoSure(it) {
  if (!isMemo(it) || isCont(it)) return false;
  const z = it.asr;
  if (!z) return !asrReady();                       // suivi au son seul : sûr seulement sans la reconnaissance
  if (z.items.some(i => LV_STRONG.has(i.kind) && !i.cont)) return true;
  const ch = z.items.find(i => i.kind === "change");
  if (ch) return !!ch.word || !lvSoundSlip(ch);    // un vrai autre mot, ou plus qu'une lettre proche
  return it.w === 0;                                 // seulement « ressemble à un autre mot » : en début de verset, c'est la mémoire
}
const lvMemoBad = vi => { const r = results[vi]; return !!r && r.items.some(lvMemoSure); };
const lvMemoUnsure = vi => { const r = results[vi]; return r ? r.items.filter(it => isMemo(it) && !isCont(it) && !lvMemoSure(it)).length : 0; };
const lvMaddBad = r => r ? r.items.filter(it => !it.asr && (it.kind === "court" || it.kind === "long") && !isCont(it)).length : 0;
// verset pas entendu en entier : dire jusqu'où la reconnaissance l'a suivi, pour savoir ce qui a manqué
function lvMissTxt(vi) {
  const d = asrDiag[vi], n = S.v[vi].w.length;
  if (!d || !d.span || d.t < (H.repT0 || 0)) return "je n'ai pas réussi à suivre ce verset. Récite-le en entier, un peu plus près de la tablette.";
  const [lo, hi] = d.span;
  if (hi < n - 1) return `je t'ai suivi jusqu'à « ${wordText(vi, hi)} », pas jusqu'à la fin du verset.`;
  if (lo > 0) return `je n'ai pas entendu le début du verset (« ${wordText(vi, 0)} »).`;
  return "je n'ai pas entendu le verset en entier.";
}
function lvEvaluate() {
  const o = lvGet(), memoIn = lvMemoBad;
  const peek = H.step === 2 && (H.hints.size > 0 || H.peeked);
  H.undo = null;
  const finish = (counted, fix) => { learnBar(); if (H.wait) { const w = H.wait; H.wait = null; w({ counted, fix }); } };
  if (H.free || H.phase === 0 || H.phase === 3) { // plusieurs versets d'un seul tenant
    const a = H.free ? H.free.a : H.link, z = H.free ? H.free.b : H.chainTo, free = !!H.free;
    H.free = null; H.fb = lvSnap(a, z);
    let bad = [], miss = [], madd = 0, uns = 0;
    for (let vi = a; vi <= z; vi++) { const r = results[vi]; if (!r || (r.stub && !r.asrOnly)) miss.push(vi); else { if (memoIn(vi)) bad.push(vi); madd += lvMaddBad(r); uns += lvMemoUnsure(vi); } }
    const counted = !miss.length && !bad.length && !peek;
    if (free) { lvApplyPhase(); markRange(); }
    else if (counted) { const ch = lvSuccess(); setStatus(ch ? lvPhaseMsg() : `Enchaînement réussi ✓${madd ? ` — ${madd} madd${madd > 1 ? "s" : ""} à corriger, regarde ci-dessous` : uns ? ` — ${uns} mot${uns > 1 ? "s" : ""} à vérifier ci-dessous (pas sûr que ce soit un oubli)` : ""}`, "ok"); }
    else {
      bad.forEach(vi => lvFail(S.id, S.v[vi].n));
      if (bad.length && !miss.length && !peek) H.undo = { verses: bad.map(vi => S.v[vi].n), chain: H.phase === 3 && H.plan.chain < H.plan.chain0 + 2 };
      if (H.phase === 3) H.plan.chain = Math.min(H.plan.chain + 1, H.plan.chain0 + 2);
      const first = bad.length ? bad[0] : miss.length ? miss[0] : a;
      H.again = true; H.againAt = [first, first]; lvSave();
    }
    if (free || !counted) setStatus(miss.length === 1 ? `Passage incomplet, verset ${S.v[miss[0]].n} : ${lvMissTxt(miss[0])}` : miss.length ? `Passage incomplet : versets ${miss.map(vi => S.v[vi].n).join(", ")} pas entendus.` : bad.length ? `Oubli ou mélange au verset ${bad.map(vi => S.v[vi].n).join(", ")} : regarde ci-dessous, on le réécoute.` : peek ? "Pas compté : tu as regardé un mot caché." : `Versets ${S.v[a].n} à ${S.v[z].n} récités sans oubli ✓`, counted ? "ok" : "court");
    finish(counted, madd > 0);
    return;
  }
  const vi = H.from, r = results[vi];
  H.fb = lvSnap(vi, vi);
  const done = !!r && (!r.stub || r.asrOnly);
  const memo = memoIn(vi), uns = lvMemoUnsure(vi);
  const madd = lvMaddBad(r);
  const other = r ? r.items.filter(it => isBad(it) && !isMemo(it) && !isCont(it)).length : 0;
  const counted = done && !memo && !peek && !(o.strict && other);
  if (counted) {
    const ph = H.phase;
    // lecture : un madd raté ajoute une lecture (3 au plus), et on réécoute le récitateur avant
    if (ph === 1 && madd) { H.plan.read = Math.min(H.plan.read + 1, H.plan.read0 + 3); H.again = true; }
    if (ph === 2 && madd) H.again = true;
    const ch = lvSuccess();
    setStatus(H.phase === 4 ? lvPhaseMsg() : ch ? lvPhaseMsg() : uns ? `Compté ✓ — ${uns} mot${uns > 1 ? "s" : ""} à vérifier ci-dessous : pas sûr que ce soit un oubli${madd ? `, et ${madd} madd${madd > 1 ? "s" : ""} à corriger` : ""}.` : madd ? `Compté, mais ${madd} madd${madd > 1 ? "s" : ""} à corriger : écoute ci-dessous${ph === 1 ? ", une lecture de plus" : ""}.` : other ? `Compté ✓ — ${other} petite${other > 1 ? "s" : ""} correction${other > 1 ? "s" : ""} ci-dessous.` : "Compté ✓", madd || other ? "court" : "ok");
  } else {
    if (done && memo) { lvFail(S.id, S.v[vi].n); if (!peek) H.undo = { verses: [S.v[vi].n], mem: H.phase === 2 && H.plan.mem < H.plan.mem0 + 3 }; if (H.phase === 2) H.plan.mem = Math.min(H.plan.mem + 1, H.plan.mem0 + 3); }
    if (H.phase === 2 || memo) H.again = true; // raté : on réécoute avant de réessayer
    lvSave();
    setStatus(!done ? `Pas compté : ${lvMissTxt(vi)}` : memo ? `Pas compté : un mot oublié, changé ou mélangé${H.phase === 2 ? " (une réussie de plus à faire)" : ""}. Regarde ci-dessous, on réécoute.` : peek ? "Pas compté : tu as regardé un mot caché. Recommence de mémoire." : `Pas compté (exigeant) : ${other} correction${other > 1 ? "s" : ""} de tajwid ou de prononciation, ci-dessous.`, "court");
  }
  finish(counted, madd > 0 || other > 0);
}

// carte « Apprendre verset par verset » de l'onglet Mémoriser
function lvGo(sid, a) { pendingL = { s: sid, a }; if (location.hash === "#s" + sid) openSurah(sid); else location.hash = "s" + sid; }
function lvNextOf(sid) { const o = lvGet(), m = o.ok[sid] || {}, n = COUNTS[sid - 1] || 1; for (let a = 1; a <= n; a++) if (!m[a]) return a; return n; }
function lvCard(v) {
  const o = lvGet();
  const box = el("div", "lv-card");
  const hd = el("div", "lv-card-h"); const t = el("div"); t.appendChild(el("b", null, "Apprendre verset par verset")); t.appendChild(el("span", null, "Écoute, lis, puis de mémoire jusqu'à réussir, et enchaîne avec les versets d'avant. Le nombre de répétitions s'adapte à chaque verset.")); hd.appendChild(t);
  hd.appendChild(el("span", "lv-card-ico", "1·2·3")); box.appendChild(hd);
  const sids = [...new Set([...Object.keys(o.s), ...Object.keys(o.ok)])].map(Number).filter(sid => Object.values(o.s[sid] || {}).some(n => n > 0) || Object.keys(o.ok[sid] || {}).length);
  sids.sort((a, b) => a - b).forEach(sid => {
    const n = COUNTS[sid - 1] || 1, done = Object.keys(o.ok[sid] || {}).length, nx = lvNextOf(sid);
    const r = el("button", "lv-row"); const l = el("span", "c-main"); l.appendChild(el("b", null, surName(sid))); l.appendChild(el("span", null, done >= n ? "Tous les versets appris ✓" : `${done}/${n} versets appris · prochain : verset ${nx}`)); r.appendChild(l);
    const bar = el("span", "lv-mini"); const f = el("i"); f.style.width = Math.round(100 * done / n) + "%"; bar.appendChild(f); r.appendChild(bar);
    r.onclick = () => lvGo(sid, nx); box.appendChild(r);
  });
  const pick = el("button", "btn primary", sids.length ? "Une autre sourate" : "Choisir une sourate"); pick.onclick = lvPick; box.appendChild(pick);
  v.appendChild(box);
}
function lvPick() {
  const body = openSheet("Apprendre une sourate");
  const q = el("input", "lv-q"); q.type = "search"; q.placeholder = "Rechercher (nom ou numéro)"; body.appendChild(q);
  const list = el("div", "lv-list"); body.appendChild(list);
  const norm = x => (x || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ'ʿʾ-]/g, "");
  const draw = () => {
    list.textContent = ""; const k = norm(q.value.trim());
    chapters.filter(c => !k || String(c.id) === k || norm(c.n).includes(k) || norm(c.fr).includes(k)).forEach(c => {
      const b = el("button", "lv-row"); const l = el("span", "c-main"); l.appendChild(el("b", null, `${c.id}. ${c.n}`)); l.appendChild(el("span", null, `${c.fr || ""} · ${c.c} versets`)); b.appendChild(l); b.appendChild(el("span", "ar-name", c.a || ""));
      b.onclick = () => { closeSheet(); setTimeout(() => lvWhere(c.id), 250); }; list.appendChild(b);
    });
  };
  q.oninput = draw; draw();
}

/* ---------- tajwid en couleurs (texte coloré de quran.com, couleurs des mushafs de tajwid) ---------- */
const TJ_CLASS = { ham_wasl: "silent", slnt: "silent", laam_shamsiyah: "silent", madda_normal: "madd2", madda_permissible: "madd246", madda_obligatory: "madd4", madda_necessary: "madd6", qalaqah: "qalqala", ghunnah: "ghunna", idgham_ghunnah: "ghunna", idgham_shafawi: "ghunna", ikhafa: "ikhfa", ikhafa_shafawi: "ikhfa", iqlab: "ikhfa", idgham_wo_ghunnah: "idgham", idgham_mutajanisayn: "idgham", idgham_mutaqaribayn: "idgham" };
const TJ_LEGEND = [["madd6", "Madd 6 temps"], ["madd4", "Madd 4–5"], ["madd246", "Madd 2, 4 ou 6"], ["madd2", "Madd 2"], ["ghunna", "Ghunna"], ["ikhfa", "Ikhfâ' / iqlâb"], ["qalqala", "Qalqala"], ["idgham", "Idghâm sans ghunna"], ["silent", "Non prononcé"]];
async function loadTajweed(id) {
  const hit = await dbGet("tj1:" + id); if (hit) return hit;
  try {
    const d = await getJSON(`${API}/quran/verses/uthmani_tajweed?chapter_number=${id}`);
    const out = {}; for (const v of d.verses || []) out[v.verse_key] = v.text_uthmani_tajweed;
    if (Object.keys(out).length) dbPut("tj1:" + id, out);
    return out;
  } catch (e) { return null; }
}
// texte balisé d'un verset -> mots, chacun une liste de morceaux [texte, règle]
function tjWords(html) {
  html = html.replace(/<span class=end>[\s\S]*?<\/span>/g, "");
  const segs = [], re = /<tajweed class=([a-z_]+)>([\s\S]*?)<\/tajweed>|<[^>]+>|([^<]+)/g; let m;
  while ((m = re.exec(html))) { if (m[1]) segs.push([m[2], TJ_CLASS[m[1]] || ""]); else if (m[3]) segs.push([m[3], ""]); }
  const words = [[]];
  for (const [t, c] of segs) t.split(/(\s+)/).forEach(p => { if (!p) return; if (/^\s+$/.test(p)) { if (words[words.length - 1].length) words.push([]); } else words[words.length - 1].push([p, c]); });
  if (!words[words.length - 1].length) words.pop();
  return words;
}
const plainOf = segs => segs.map(x => x[0]).join("");
// même mot ? (lettres de base seulement : les deux textes de quran.com peuvent écrire un signe un peu différemment)
const sameText = (a, b) => RihalSearch.norm(a).join("") === RihalSearch.norm(b).join("");
let tjCache = {};
async function applyTajweed() {
  if (!S) return;
  const on = !!settings().tajweed && !calibMode;
  $("tjBtn").setAttribute("aria-pressed", on ? "true" : "false");
  const lg = $("tjLegend"); lg.hidden = !on;
  if (on && !lg.children.length) { TJ_LEGEND.forEach(([k, t]) => { const s = el("span"); const i = el("i"); i.style.background = `var(--tj-${k})`; s.append(i, document.createTextNode(t)); lg.appendChild(s); }); lg.title = "Ce que veulent dire les couleurs"; }
  const sid = S.id;
  const maps = on ? await Promise.all(S.sur.map(s => tjCache[s] || (tjCache[s] = loadTajweed(s).then(d => { if (!d) delete tjCache[s]; return d; })))) : [];
  if (!S || S.id !== sid) return;
  if (on && maps.some(d => !d)) setStatus("Tajwid en couleurs : impossible de charger les couleurs de cette sourate (connexion internet ?).", "court");
  const all = Object.assign({}, ...maps.filter(Boolean));
  S.v.forEach((V, vi) => {
    const key = `${+V.k.slice(0, 3)}:${V.n}`, html = on && all[key];
    const tw = html ? tjWords(html) : null, ok = tw && tw.length === V.w.length;
    V.w.forEach(([txt], wi) => {
      const w = wordEls[vi] && wordEls[vi][wi]; if (!w) return;
      const t = w.firstChild; w._g = null;
      if (ok && sameText(plainOf(tw[wi]), txt)) {
        t.textContent = "";
        for (const [p, c] of tw[wi]) t.appendChild(c ? el("span", "tj tj-" + c, disp(p)) : document.createTextNode(disp(p)));
      } else if (t.childNodes.length !== 1 || t.textContent !== disp(txt)) t.textContent = disp(txt);
    });
  });
}
function openTjLegend() {
  const body = openSheet("Tajwid en couleurs");
  body.appendChild(el("p", "fix", "Chaque couleur montre une règle à appliquer, comme dans les mushafs de tajwid. Les couleurs restent pendant que Rihal suit ta voix (le mot en cours s'éclaire)."));
  const ex = { madd6: "Madd obligatoire (lâzim) : 6 temps.", madd4: "Madd joint (muttasil) : 4 à 5 temps.", madd246: "Madd séparé ou de fin de verset : 2, 4 ou 6 temps (al-Husary : 4).", madd2: "Madd naturel : 2 temps.", ghunna: "Ghunna : son nasal tenu 2 temps (nûn/mîm avec chadda, idghâm avec ghunna).", ikhfa: "Ikhfâ' et iqlâb : nûn caché, avec ghunna.", qalqala: "Qalqala : la lettre rebondit (ق ط ب ج د) quand elle a un soukoun.", idgham: "Idghâm sans ghunna : la lettre se fond dans la suivante.", silent: "Non prononcé : hamzat wasl, lâm shamsiyya, lettre muette." };
  TJ_LEGEND.forEach(([k, t]) => { const r = el("div", "vrow"); const l = el("span"); const b = el("b", "tj-" + k, t); l.appendChild(b); l.appendChild(el("span", "h-sub", " · " + ex[k])); r.appendChild(l); body.appendChild(r); });
  body.appendChild(el("p", "credit", "Texte coloré : quran.com (règles de tajwid de la lecture de Hafs)."));
}

/* ---------- compteur de répétitions ---------- */
// Il compte tout seul chaque fois que tu récites la sourate (ou ta portion de hifz) jusqu'au bout ; tu peux aussi
// ajouter ou retirer une répétition à la main. Le compteur repart de zéro chaque jour, le total est gardé.
const repKey = () => !S ? null : H ? `${S.id}:${H.from + 1}-${H.to + 1}` : String(S.id);
function repGet(k) { const R = store.get("reps", {}), e = R[k] || { d: dstr(), n: 0, tot: 0 }; if (e.d !== dstr()) { e.d = dstr(); e.n = 0; } return e; }
function repSet(k, e) { const R = store.get("reps", {}); R[k] = e; store.set("reps", R); }
function repShow(bump) {
  const k = repKey(), b = $("repBtn"); if (!k || calibMode) { b.hidden = true; return; }
  b.hidden = false; const e = repGet(k), goal = settings().repGoal || 0;
  $("repN").textContent = goal ? `${e.n}/${goal}` : String(e.n);
  if (bump) { b.classList.remove("bump"); void b.offsetWidth; b.classList.add("bump"); }
}
function repAdd(d) { const k = repKey(); if (!k) return 0; const e = repGet(k); e.n = Math.max(0, e.n + d); e.tot = Math.max(0, (e.tot || 0) + d); repSet(k, e); repShow(d > 0); return e.n; }
// un verset vient d'être corrigé : la récitation est-elle allée jusqu'au bout ?
function repPass(vi) {
  if (!S || !S.id || calibMode || (H && H.mode === "verset")) return; // (le mode « verset » a son propre compteur)
  const first = H ? Math.min(H.link, H.from) : 0, last = H ? H.to : S.v.length - 1;
  S.pass = S.pass || new Set(); S.pass.add(vi);
  if (vi !== last) return;
  const from = Math.min(...S.pass), n = last - from + 1;
  // il faut avoir récité au moins les deux tiers des versets depuis l'endroit où il a commencé ce passage
  if (S.pass.size >= Math.max(1, Math.ceil(0.66 * n)) && (from <= first || n >= 3)) {
    const c = repAdd(1), goal = settings().repGoal || 0;
    setTimeout(() => setStatus(goal && c >= goal ? `${c} répétitions sur ${goal} : objectif atteint ✓` : `Récitée ${c} fois aujourd'hui ✓${goal ? ` (objectif : ${goal})` : ""}`, "ok"), 1500);
  }
  S.pass = new Set();
}
function openRep() {
  const k = repKey(); if (!k) return;
  const body = openSheet(H ? `Répétitions · v. ${H.from + 1}–${H.to + 1}` : `Répétitions · ${S.c.n}`);
  const draw = () => {
    body.textContent = "";
    const e = repGet(k), goal = settings().repGoal || 0;
    body.appendChild(el("div", "rep-big", goal ? `${e.n} / ${goal}` : String(e.n)));
    body.appendChild(el("p", "rep-sub", `fois aujourd'hui · ${e.tot || 0} au total`));
    const a = el("div", "rep-acts");
    const m = el("button", "btn", "−1"), p = el("button", "btn primary", "+1"), z = el("button", "btn", "0");
    m.onclick = () => { repAdd(-1); draw(); }; p.onclick = () => { repAdd(1); draw(); };
    z.onclick = () => { const x = repGet(k); x.tot = Math.max(0, (x.tot || 0) - x.n); x.n = 0; repSet(k, x); repShow(); draw(); };
    a.append(m, p, z); body.appendChild(a);
    const lab = el("div", "field"); lab.appendChild(el("span", "rep-sub", "Objectif de répétitions"));
    const ch = el("div", "chips"); [0, 3, 5, 7, 10, 20, 40].forEach(n => { const c = el("button", "chip" + (goal === n ? " on" : ""), n ? String(n) : "aucun"); c.onclick = () => { saveSettings({ repGoal: n }); repShow(); draw(); }; ch.appendChild(c); });
    lab.appendChild(ch); body.appendChild(lab);
    body.appendChild(el("p", "h-note", "Rihal compte tout seul chaque fois que tu récites " + (H ? "ta portion" : "la sourate") + " jusqu'au dernier verset (en ayant récité au moins les deux tiers du passage). Tu peux aussi ajouter une répétition à la main, par exemple quand tu récites sans le micro."));
  };
  draw();
}

/* ---------- objectif : plan de mémorisation (ou de révision) + tableau de suivi ---------- */
// Tu choisis une portion (juz, hizb, sourates, pages, tout le Coran) et une durée : Rihal calcule les pages à faire par
// jour, par semaine, par mois, et les répartit jour par jour. Le suivi se remplit tout seul avec tes récitations :
// un verset récité sans oubli est fait ; un verset où tu as oublié ou changé un mot est « à revoir ».
const RP = window.RihalPlan;
const JUZ_NAME = { 1: "Alif Lâm Mîm", 2: "Sayaqûl", 27: "Qâla fa-mâ khatbukum", 28: "Qad samiʿa", 29: "Tabâraka", 30: "ʿAmma" };
const OBJ_TYPES = [["juz", "Juz"], ["hizb", "Hizb"], ["sourate", "Sourates"], ["page", "Pages du mushaf"], ["tout", "Tout le Coran"]];
const WD = ["L", "M", "M", "J", "V", "S", "D"];
const objGet = () => store.get("objectif", null);
const objSet = o => store.set("objectif", o);
// suivi verset par verset : "s:a" -> { d: date de la dernière récitation, ok: fois sans oubli, ko: fois avec oubli, st: 0 juste · 1 oubli/mot changé · 2 tajwid seulement }
const prog = () => store.get("prog", {});
const startName = x => { const [s, a] = RP.sa(x); return `${surName(s)}${a > 1 ? " " + a : ""}`; };
function unitLabelObj(type, k) {
  const st = { juz: () => RP.range("juz", k)[0], hizb: () => RP.range("hizb", k)[0], page: () => RP.range("page", k)[0] }[type];
  if (type === "juz") return `Juz ${k}${JUZ_NAME[k] ? " · " + JUZ_NAME[k] : ""} (${startName(st())})`;
  if (type === "hizb") return `Hizb ${k} (${startName(st())})`;
  if (type === "page") return `Page ${k} (${startName(st())})`;
  if (type === "sourate") return `${k}. ${surName(k)}`;
  return "";
}
const objMax = t => ({ juz: 30, hizb: 60, sourate: 114, page: 604 })[t] || 1;
function scopeLabel(o) {
  if (o.type === "tout") return "Tout le Coran";
  const one = +o.from === +o.to, lo = Math.min(o.from, o.to), hi = Math.max(o.from, o.to);
  if (o.type === "juz") return one ? `Juz ${lo}${JUZ_NAME[lo] ? " · " + JUZ_NAME[lo] : ""}` : `Juz ${lo} à ${hi}`;
  if (o.type === "hizb") return one ? `Hizb ${lo}` : `Hizb ${lo} à ${hi}`;
  if (o.type === "page") return one ? `Page ${lo}` : `Pages ${lo} à ${hi}`;
  return one ? surName(lo) : `${surName(lo)} → ${surName(hi)}`;
}
const fmtN = (x, d = 1) => { const v = Math.round(x * 10 ** d) / 10 ** d; return String(v).replace(".", ","); };
const pagesTxt = x => x < 0.95 ? `${fmtN(x * 15, 0)} lignes` : `${fmtN(x)} page${x >= 1.95 ? "s" : ""}`;
const partTxt = c => `${surName(c.s)} ${c.a === c.b ? c.a : c.a + "–" + c.b}`;
const partTxtFull = c => c.a === 1 && c.b === (COUNTS[c.s - 1] || 0) ? `${surName(c.s)} (en entier)` : partTxt(c);
const dLong = d => { const t = RP.parse(d); return t.toLocaleDateString("fr-FR", t.getFullYear() === new Date().getFullYear() ? { weekday: "long", day: "numeric", month: "long" } : { day: "numeric", month: "long", year: "numeric" }); };
const pagesOf = parts => { const a = Math.min(...parts.map(c => Math.min(c.p0, c.p1))), b = Math.max(...parts.map(c => Math.max(c.p0, c.p1))); return a === b ? `page ${a}` : `pages ${a}–${b}`; };

// enregistre le résultat d'un verset récité (appelé à chaque correction, et quand la reconnaissance la complète)
const noted = new WeakMap();
function noteVerse(vi) {
  if (!S || !S.id || calibMode || !results[vi]) return;
  const res = results[vi], V = S.v[vi]; if (!V) return;
  const hint = H && [...(H.hints || [])].some(k => +k.split(":")[0] === vi);
  const forgot = hint || res.items.some(isMemo);
  const tj = res.items.some(it => isBad(it) && !isMemo(it));
  const st = forgot ? 1 : tj ? 2 : 0;
  const P = prog(), k = `${S.id}:${V.n}`, e = P[k] || { ok: 0, ko: 0 };
  const prev = noted.get(res);
  if (prev == null) { if (forgot) e.ko++; else e.ok++; }
  else if ((prev === 1) !== forgot) { if (forgot) { e.ko++; e.ok = Math.max(0, e.ok - 1); } else { e.ok++; e.ko = Math.max(0, e.ko - 1); } }
  noted.set(res, st);
  e.d = dstr(); e.st = st; P[k] = e;
  store.set("prog", P);
}
// état d'un verset pour l'objectif : "ok" fait, "bad" à revoir (oubli), "tj" fait mais tajwid à soigner, null pas encore
function vState(x, since, P) {
  const [s, a] = RP.sa(x), e = P[`${s}:${a}`];
  if (!e || !e.d || e.d < since) return null;
  return e.st === 1 ? "bad" : e.st === 2 ? "tj" : "ok";
}
// versets déjà appris au début de l'objectif (dans l'ordre de travail) : le plan commence après
function objKnown(o) { if (!o.known) return []; const [g0, g1] = RP.range(o.type, o.from, o.to); return RP.order(g0, g1, o.dir).slice(0, o.known); }
function objPlan(o) {
  const base = { type: o.type, from: o.from, to: o.to, dir: o.dir, days: o.days };
  if (!o.re && o.known) { const [g0, g1] = RP.range(o.type, o.from, o.to); base.list = RP.order(g0, g1, o.dir).slice(o.known); if (!base.list.length) base.list = [g1]; }
  if (o.re) return RP.make({ ...base, list: o.re.list, start: o.re.start, n: Math.max(1, RP.workDays(o.re.start, o.end, null).length), unit: "jours" });
  return RP.make({ ...base, start: o.start, n: o.n, unit: o.unit });
}
function dayState(day, o, P) {
  const today = dstr();
  if (o.marks && o.marks[day.date]) return "ok";
  let ok = 0, bad = 0, any = 0;
  for (const x of day.verses) { const st = vState(x, o.start, P); if (st) any++; if (st === "ok" || st === "tj") ok++; if (st === "bad") bad++; }
  if (bad) return "bad";
  if (ok === day.verses.length && ok) return "ok";
  if (day.date < today) return any ? "part-late" : "late";
  return any ? "part" : "todo";
}
const ST_TXT = { ok: ["✓ Fait", "ok"], bad: ["⚠ À revoir", "bad"], late: ["✗ En retard", "late"], "part-late": ["… Pas fini", "late"], part: ["… Commencé", "part"], todo: ["· À faire", "todo"] };
function goVerse(s, a) { store.set("last", { s, v: a - 1 }); if (location.hash === "#s" + s) openSurah(s); else location.hash = "s" + s; }
function objSummary(o) {
  const pl = objPlan(o), P = prog(), today = dstr();
  const [g0, g1] = RP.range(o.type, o.from, o.to);
  let done = 0, donePages = 0, bad = 0, tj = 0;
  for (let x = g0; x <= g1; x++) { const st = vState(x, o.start, P); if (st === "ok" || st === "tj") { done++; donePages += RP.weight(x); } if (st === "bad") bad++; if (st === "tj") tj++; }
  for (const d of pl.days) if (o.marks && o.marks[d.date]) for (const x of d.verses) if (!vState(x, o.start, P)) { done++; donePages += RP.weight(x); }
  let knownPages = 0; for (const x of objKnown(o)) { knownPages += RP.weight(x); if (!vState(x, o.start, P)) { done++; donePages += RP.weight(x); } }
  const total = RP.order(g0, g1, "debut").reduce((t, x) => t + RP.weight(x), 0);
  const expected = (o.re ? o.re.before : knownPages) + pl.days.filter(d => d.date < today).reduce((t, d) => t + d.pages, 0);
  const todayDay = pl.days.find(d => d.date === today) || null;
  return { pl, P, g0, g1, done, donePages, bad, tj, total, expected: Math.min(total, expected), todayDay, verses: g1 - g0 + 1 };
}
function objCard() {
  const box = $("objCard"); if (!box) return;
  box.textContent = "";
  const o = objGet(), t = el("div");
  t.appendChild(el("b", null, "Mon objectif"));
  if (!o) { t.appendChild(el("span", null, "Un juz, un hizb, des sourates : choisis une durée, Rihal calcule tes pages par jour.")); box.appendChild(t); box.appendChild(el("span", "oc-r", "＋")); }
  else {
    const m = objSummary(o), d = m.todayDay;
    t.appendChild(el("span", null, `${scopeLabel(o)} · ${d ? "aujourd'hui : " + d.parts.slice(0, 2).map(partTxt).join(", ") + (d.parts.length > 2 ? "…" : "") : "pas de portion prévue aujourd'hui"}`));
    box.appendChild(t);
    const r = el("span", "oc-r"); r.appendChild(el("span", null, `${Math.round(m.donePages / m.total * 100)} %`)); r.appendChild(el("span", null, `${fmtN(m.pl.perDay)} p./jour`)); box.appendChild(r);
  }
  box.onclick = () => { location.hash = "objectif"; };
}

// ----- l'écran « Mon objectif »
let objDraft = null;
function renderObjectif() {
  const v = $("objectif"); v.textContent = "";
  const bar = el("header", "bar");
  const back = el("button", "icon-btn"); back.setAttribute("aria-label", "Accueil"); back.innerHTML = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M15.4 5.4 14 4l-8 8 8 8 1.4-1.4L8.8 12z"/></svg>'; back.onclick = () => { location.hash = ""; };
  bar.appendChild(back); const tt = el("div", "bar-title"); tt.appendChild(el("span", "h-title", "Mon objectif")); tt.appendChild(el("span", "ar-name", "هَدَف")); bar.appendChild(tt);
  const hz2 = el("button", "btn", "Mon hifz"); hz2.onclick = () => { location.hash = "hifz"; }; bar.appendChild(hz2);
  v.appendChild(bar);
  const o = objGet();
  if (!o || objDraft) objForm(v, o); else objView(v, o);
}
function objForm(v, cur0) {
  const d = objDraft = objDraft || (cur0 ? { ...cur0 } : { type: "juz", from: 30, to: 30, dir: "fin", n: 2, unit: "mois", start: dstr(), days: [true, true, true, true, true, true, true], mode: "apprendre" });
  v.appendChild(el("p", "h-note", "Choisis ce que tu veux apprendre (ou réviser) et en combien de temps. Le calcul se met à jour pendant que tu choisis."));
  const box = el("div", "settings");
  const sel = (label, opts, val, on) => { const lab = el("label", "field"); lab.appendChild(el("span", null, label)); const s = el("select"); opts.forEach(([k, t]) => { const op = el("option", null, t); op.value = k; s.appendChild(op); }); s.value = val; s.onchange = () => on(s.value); lab.appendChild(s); return lab; };
  box.appendChild(sel("But", [["apprendre", "Apprendre par cœur (hifz)"], ["reviser", "Réviser ce que je connais déjà"]], d.mode, x => { d.mode = x; redraw(); }));
  box.appendChild(sel("Portion", OBJ_TYPES, d.type, x => { d.type = x; d.known = 0; const mx = objMax(x); d.from = x === "juz" ? 30 : x === "hizb" ? 59 : x === "sourate" ? 78 : x === "page" ? 582 : 1; d.to = x === "juz" ? 30 : x === "hizb" ? 60 : x === "sourate" ? 114 : x === "page" ? 604 : 1; if (d.to > mx) d.to = mx; redraw(true); }));
  if (d.type !== "tout") {
    const mx = objMax(d.type), opts = []; for (let k = 1; k <= mx; k++) opts.push([k, unitLabelObj(d.type, k)]);
    const r2 = el("div", "o-row2");
    r2.appendChild(sel("De", opts, d.from, x => { d.from = +x; d.known = 0; if (d.to < d.from) d.to = d.from; redraw(true); }));
    r2.appendChild(sel("À", opts, d.to, x => { d.to = +x; d.known = 0; if (d.to < d.from) d.from = d.to; redraw(true); }));
    box.appendChild(r2);
  }
  box.appendChild(sel("Ordre", [["fin", "De la fin vers le début (an-Nâs d'abord)"], ["debut", "Du début vers la fin"]], d.dir, x => { d.dir = x; d.known = 0; redraw(); }));
  // où j'en suis : ce qui est déjà appris au début (dans l'ordre choisi), pour partir de là
  if (d.mode === "apprendre") {
    const [k0, k1] = RP.range(d.type, d.from, d.to), parts = RP.chunks(RP.order(k0, k1, d.dir));
    const ends = []; let acc = 0; parts.forEach(c => { acc += c.n; ends.push(acc); });
    d.known = Math.max(0, Math.min(+d.known || 0, acc - 1));
    let pi = 0; while (pi < parts.length && ends[pi] <= d.known) pi++; // morceau (sourate) où l'on s'arrête
    const fullK = pi ? ends[pi - 1] : 0, partK = d.known - fullK;
    const first = parts[0];
    const o1 = [[0, "Rien, je pars du début"]]; for (let i = 0; i < parts.length - 1; i++) o1.push([i + 1, i === 0 ? `${partTxtFull(parts[0])}` : `De ${surName(first.s)} jusqu'à ${surName(parts[i].s)} (en entier)`]);
    const r4 = el("div", "o-row2");
    r4.appendChild(sel("Déjà appris", o1, pi, x => { const i = +x; d.known = i ? ends[i - 1] : 0; redraw(); }));
    const nx = parts[pi];
    if (nx && nx.n > 1) { const o2 = [[0, "rien"]]; for (let a = nx.a; a < nx.b; a++) o2.push([a - nx.a + 1, a === nx.a ? `le verset ${a}` : `versets ${nx.a} à ${a}`]); r4.appendChild(sel(`Et dans ${surName(nx.s)}`, o2, partK, x => { d.known = fullK + +x; redraw(); })); }
    box.appendChild(r4);
  }
  // durée
  const lab = el("label", "field"); lab.appendChild(el("span", null, "En combien de temps ?"));
  const r3 = el("div", "o-row3"), num = el("input"); num.type = "number"; num.min = 1; num.max = 999; num.value = d.n; num.inputMode = "numeric";
  num.onchange = () => { const k = Math.max(1, Math.min(999, Math.round(+num.value || 1))); d.n = k; redraw(); }; // (au changement, pas à chaque touche : le clavier reste ouvert)
  r3.appendChild(num);
  const us = el("select"); [["jours", "jour(s)"], ["semaines", "semaine(s)"], ["mois", "mois"]].forEach(([k, t]) => { const op = el("option", null, t); op.value = k; us.appendChild(op); }); us.value = d.unit; us.onchange = () => { d.unit = us.value; redraw(); };
  r3.appendChild(us); lab.appendChild(r3); box.appendChild(lab);
  const quick = el("div", "chips"); [[1, "jours", "1 jour"], [3, "jours", "3 jours"], [1, "semaines", "1 sem."], [1, "mois", "1 mois"], [2, "mois", "2 mois"], [3, "mois", "3 mois"], [6, "mois", "6 mois"], [12, "mois", "1 an"]].forEach(([n, u, t]) => { const c = el("button", "chip" + (+d.n === n && d.unit === u ? " on" : ""), t); c.type = "button"; c.onclick = () => { d.n = n; d.unit = u; redraw(); }; quick.appendChild(c); });
  box.appendChild(quick);
  const lab2 = el("label", "field"); lab2.appendChild(el("span", null, "À partir du"));
  const dt = el("input"); dt.type = "date"; dt.value = d.start; dt.onchange = () => { if (/^\d{4}-\d\d-\d\d$/.test(dt.value)) { d.start = dt.value; redraw(); } };
  lab2.appendChild(dt); box.appendChild(lab2);
  const lab3 = el("div", "field"); lab3.appendChild(el("span", null, "Jours de travail dans la semaine"));
  const ch = el("div", "chips"); WD.forEach((t, i) => { const c = el("button", "chip" + (d.days[i] ? " on" : ""), t); c.type = "button"; c.onclick = () => { d.days[i] = !d.days[i]; if (!d.days.some(Boolean)) d.days[i] = true; redraw(); }; ch.appendChild(c); });
  lab3.appendChild(ch); box.appendChild(lab3);
  v.appendChild(box);
  // le calcul
  const p = objPlan(d), calc = el("div", "o-calc");
  const kn = d.mode === "apprendre" ? objKnown(d) : [];
  if (kn.length) calc.appendChild(el("span", "h-note", `Déjà appris : ${kn.length} versets (${pagesTxt(kn.reduce((t, x) => t + RP.weight(x), 0))}). Le plan commence après.`));
  calc.appendChild(el("span", null, `${scopeLabel(d)} : ${kn.length ? "reste " : ""}${fmtN(p.total)} pages, ${p.verses} versets · du ${dLong(d.start)} au ${dLong(p.end)} (${p.days.length} jour${p.days.length > 1 ? "s" : ""} de travail)`));
  const big = el("div", "o-big", `${pagesTxt(p.perDay)} par jour`); calc.appendChild(big);
  const span = RP.workDays(d.start, p.end, null).length;
  calc.appendChild(el("span", null, `${span >= 7 ? `soit ${pagesTxt(p.perWeek)} par semaine` : `${p.days.length} jour${p.days.length > 1 ? "s" : ""} de travail`}${span >= 28 ? ` · ${pagesTxt(p.perMonth)} par mois` : ""}${p.perDay >= 0.95 ? ` · environ ${fmtN(p.lines, 0)} lignes par jour` : ""} (mushaf de Médine, 15 lignes par page)`));
  const hard = d.mode === "apprendre" ? p.perDay > 2 ? "C'est un rythme très soutenu : beaucoup de maîtres conseillent plutôt une demi-page à une page par jour, avec la révision à côté." : p.perDay < 0.2 ? "Rythme très doux : idéal pour bien ancrer, ou à côté des études." : null : null;
  if (hard) calc.appendChild(el("span", "h-note", hard));
  if (p.days[0]) calc.appendChild(el("span", "h-note", `1er jour : ${p.days[0].parts.map(partTxt).join(", ")}.`));
  v.appendChild(calc);
  const acts = el("div", "acts");
  const ok = el("button", "btn primary", cur0 ? "Enregistrer les changements" : "Créer mon objectif");
  ok.onclick = () => {
    const o = { ...d, end: p.end, created: cur0 ? cur0.created : dstr(), marks: cur0 && cur0.start === d.start ? cur0.marks || {} : {} }; delete o.re;
    if (o.mode !== "apprendre") delete o.known;
    if (o.known) { const lv = lvGet(); for (const x of objKnown(o)) { const [ss, aa] = RP.sa(x); lv.ok[ss] = lv.ok[ss] || {}; if (!lv.ok[ss][aa]) lv.ok[ss][aa] = "avant"; } lvSet(lv); }
    objSet(o); objDraft = null; renderObjectif();
  };
  acts.appendChild(ok);
  if (cur0) { const c = el("button", "btn", "Annuler"); c.onclick = () => { objDraft = null; renderObjectif(); }; acts.appendChild(c); }
  v.appendChild(acts);
  function redraw(scroll) { const y = window.scrollY; renderObjectif(); if (!scroll) window.scrollTo(0, y); }
}
function objView(v, o) {
  const m = objSummary(o), today = dstr(), pl = m.pl;
  // en-tête : le calcul
  const calc = el("div", "o-calc");
  calc.appendChild(el("b", null, `${o.mode === "reviser" ? "Réviser" : "Apprendre"} : ${scopeLabel(o)}`));
  calc.appendChild(el("span", null, `${fmtN(m.total)} pages · ${m.verses} versets · du ${dLong(o.start)} au ${dLong(o.end)}${o.dir === "fin" ? " · de la fin vers le début" : ""}`));
  const g = el("div", "h-stats");
  const span = RP.workDays(o.start, o.end, null).length;
  [[pagesTxt(pl.perDay), "par jour"], span >= 7 ? [pagesTxt(pl.perWeek), "par semaine"] : [`${pl.days.length}`, "jours de travail"], span >= 28 ? [pagesTxt(pl.perMonth), "par mois"] : [pagesTxt(m.total), "au total"], [`${fmtN(pl.lines, 0)}`, "lignes par jour"]].forEach(([a, b]) => { const c = el("div", "h-stat"); c.appendChild(el("b", null, a)); c.appendChild(el("span", null, b)); g.appendChild(c); });
  calc.appendChild(g);
  v.appendChild(calc);
  // avancement
  const pr = el("div", "h-prog"); const fill = el("i"); fill.style.width = Math.max(0.5, m.donePages / m.total * 100).toFixed(1) + "%"; pr.appendChild(fill); v.appendChild(pr);
  const diff = m.donePages - m.expected;
  const ahead = Math.abs(diff) < Math.max(0.25, pl.perDay * 0.5) ? "Tu es dans les temps." : diff > 0 ? `En avance de ${pagesTxt(diff)}.` : `En retard de ${pagesTxt(-diff)}.`;
  v.appendChild(el("p", "h-note", `${fmtN(m.donePages)} / ${fmtN(m.total)} pages faites (${Math.round(m.donePages / m.total * 100)} %) · prévu avant aujourd'hui : ${fmtN(m.expected)} pages. ${today > o.end ? "La période est terminée." : ahead}`));
  // aujourd'hui
  v.appendChild(el("h3", "sub-h", "Aujourd'hui"));
  const d = m.todayDay;
  if (!d) v.appendChild(el("p", "h-tip", today < o.start ? `L'objectif commence ${dLong(o.start)}.` : today > o.end ? "Objectif terminé. Fais le point sur ce qui reste à revoir ci-dessous, ou fixe-toi un nouvel objectif." : "Jour de repos ✓. Tu peux réviser ce qui est à revoir."));
  else {
    const st = dayState(d, o, m.P);
    const b = el("button", "h-task" + (o.mode === "reviser" ? " m-manzil" : ""));
    const l = el("span", "h-task-l"); l.appendChild(el("span", "h-kind", `${o.mode === "reviser" ? "Révision" : "Nouveau"} du jour · ${pagesTxt(d.pages)}`));
    l.appendChild(el("b", null, d.parts.map(partTxt).join(" · ")));
    l.appendChild(el("span", "h-sub", `${pagesOf(d.parts)} · ${ST_TXT[st][0]}`));
    b.appendChild(l); b.appendChild(el("span", "h-go", "Réciter"));
    const first = d.parts.find(c => { for (let a = c.a; a <= c.b; a++) if (vState(RP.g(c.s, a), o.start, m.P) !== "ok") return true; return false; }) || d.parts[0];
    b.onclick = () => goVerse(first.s, first.a);
    v.appendChild(b);
    const acts = el("div", "acts");
    const mk = el("button", "btn", o.marks && o.marks[today] ? "✓ Marqué comme fait (annuler)" : "Marquer comme fait");
    mk.onclick = () => { const oo = objGet(); oo.marks = oo.marks || {}; if (oo.marks[today]) delete oo.marks[today]; else oo.marks[today] = 1; objSet(oo); renderObjectif(); };
    acts.appendChild(mk); v.appendChild(acts);
    v.appendChild(el("p", "h-note", "Le suivi se remplit tout seul quand tu récites avec Rihal : un verset récité sans oubli est fait, un verset où un mot a été oublié ou changé passe « à revoir »."));
  }
  // à revoir (d'après tes récitations)
  const rev = [], tjl = [];
  for (let x = m.g0; x <= m.g1; x++) { const st = vState(x, "0000", m.P); if (st === "bad") rev.push(x); else if (st === "tj") tjl.push(x); }
  const group = list => { const out = []; for (const x of list) { const [s, a] = RP.sa(x), L = out[out.length - 1]; if (L && L.s === s && a === L.b + 1) L.b = a; else if (L && L.s === s) { L.more.push([L.a, L.b]); L.a = a; L.b = a; } else out.push({ s, a, b: a, more: [] }); } return out.map(r => ({ s: r.s, ranges: [...r.more, [r.a, r.b]] })); };
  v.appendChild(el("h3", "sub-h", "À revoir (d'après tes récitations)"));
  if (!rev.length && !tjl.length) v.appendChild(el("p", "empty", m.done ? "Rien à revoir pour l'instant ✓" : "Récite avec Rihal : les versets où tu oublies un mot apparaîtront ici."));
  const revRow = (r, cls, what) => {
    const row = el("div", "o-rev" + (cls ? " " + cls : "")), t = el("span");
    t.appendChild(el("b", null, surName(r.s))); t.appendChild(el("span", "h-sub", `${what} : v. ${r.ranges.map(([a, b]) => a === b ? a : a + "–" + b).join(", ")}`));
    row.appendChild(t); const go = el("button", "btn", "Réviser"); go.onclick = () => goVerse(r.s, r.ranges[0][0]); row.appendChild(go);
    v.appendChild(row);
  };
  group(rev).forEach(r => revRow(r, "", "oubli ou mot changé"));
  group(tjl).slice(0, 8).forEach(r => revRow(r, "tj", "tajwid à soigner (madd, ghunna)"));
  // ce qui est solide
  const solid = (() => { let n = 0; for (let x = m.g0; x <= m.g1; x++) { const [s, a] = RP.sa(x), e = m.P[`${s}:${a}`]; if (e && e.st !== 1 && e.ok >= 2) n++; } return n; })();
  if (solid) v.appendChild(el("p", "h-note", `Solides (récités au moins 2 fois sans oubli) : ${solid} verset${solid > 1 ? "s" : ""} sur ${m.verses}. Ils n'ont besoin que de la révision habituelle.`));
  // le tableau de suivi
  v.appendChild(el("h3", "sub-h", "Tableau de suivi"));
  const lg = el("div", "o-legend"); ["ok", "bad", "late", "part", "todo"].forEach(k => lg.appendChild(el("span", "o-st " + ST_TXT[k][1], ST_TXT[k][0]))); v.appendChild(lg);
  const tbl = el("table", "o-tbl"), th = el("tr");
  const weekly = pl.days.length > 45;
  [weekly ? "Semaine" : "Jour", "Portion", "Pages", "État"].forEach((h, i) => { const c = el("th", i === 2 ? "o-num" : null, h); th.appendChild(c); });
  tbl.appendChild(th);
  const rows = weekly ? (() => { const W = []; for (const day of pl.days) { const k = Math.floor((RP.parse(day.date) - RP.parse(pl.days[0].date)) / (7 * DAY)); (W[k] = W[k] || { date: day.date, last: day.date, verses: [], pages: 0, list: [] }); W[k].last = day.date; W[k].verses.push(...day.verses); W[k].pages += day.pages; W[k].list.push(day); } return W.filter(Boolean).map(w => ({ ...w, parts: RP.chunks(w.verses) })); })() : pl.days;
  rows.forEach((r, i) => {
    const tr = el("tr", "go");
    const isToday = weekly ? r.date <= today && today <= r.last : r.date === today;
    const st = weekly ? (() => { const ss = r.list.map(dd => dayState(dd, o, m.P)); return ss.includes("bad") ? "bad" : ss.every(x => x === "ok") ? "ok" : ss.some(x => x === "late" || x === "part-late") ? "late" : ss.some(x => x !== "todo") ? "part" : "todo"; })() : dayState(r, o, m.P);
    if (isToday) tr.classList.add("today"); if (st === "late" || st === "part-late") tr.classList.add("late");
    tr.appendChild(el("td", null, weekly ? `S${i + 1} · ${fmtDay(r.date)}` : fmtDay(r.date)));
    const parts = r.parts.map(partTxt); tr.appendChild(el("td", null, parts.length > 3 ? `${parts[0]} … ${parts[parts.length - 1]}` : parts.join(" · ")));
    tr.appendChild(el("td", "o-num", fmtN(r.pages)));
    tr.appendChild(el("td", "o-st " + ST_TXT[st][1], ST_TXT[st][0]));
    tr.onclick = () => goVerse(r.parts[0].s, r.parts[0].a);
    tbl.appendChild(tr);
  });
  v.appendChild(tbl);
  // actions
  v.appendChild(el("h3", "sub-h", "Ajuster"));
  const acts = el("div", "acts");
  const rest = [];
  for (const day of pl.days) for (const x of day.verses) if (!(o.marks && o.marks[day.date]) && !["ok", "tj"].includes(vState(x, o.start, m.P))) rest.push(x);
  if (today <= o.end && rest.length) {
    const re = el("button", "btn primary", "Recalculer le rythme à partir d'aujourd'hui");
    re.onclick = () => { const oo = objGet(); oo.re = { start: today, list: rest, before: m.donePages }; objSet(oo); renderObjectif(); };
    acts.appendChild(re);
  }
  const ed = el("button", "btn", "Modifier l'objectif"); ed.onclick = () => { objDraft = { ...o }; delete objDraft.re; renderObjectif(); }; acts.appendChild(ed);
  if (o.mode !== "reviser") {
    const ah = el("button", "btn", "Ajouter ces sourates à Mon hifz");
    ah.onclick = async () => {
      ah.disabled = true;
      const sur = []; for (const x of RP.order(m.g0, m.g1, o.dir)) { const s = RP.sa(x)[0]; if (!sur.includes(s)) sur.push(s); }
      let ok = 0; for (const s of sur) if (await addSurah(s, false)) ok++;
      alertMsg(v, ok === sur.length ? `${ok} sourate${ok > 1 ? "s" : ""} ajoutée${ok > 1 ? "s" : ""} à Mon hifz, dans l'ordre de ton objectif (sourates entières).` : "Certaines sourates n'ont pas pu être chargées : vérifie ta connexion.");
      ah.disabled = false;
    };
    acts.appendChild(ah);
  }
  const del = el("button", "btn ghost", "Supprimer l'objectif"); del.onclick = () => { if (!confirm("Supprimer cet objectif ? Le suivi de tes versets récités est gardé.")) return; store.set("objectif", null); renderObjectif(); }; acts.appendChild(del);
  v.appendChild(acts);
  if (o.re) v.appendChild(el("p", "h-note", `Rythme recalculé le ${dLong(o.re.start)} : ce qui restait est réparti jusqu'au ${dLong(o.end)}.`));
}

/* ---------- reconnaissance vocale (reco.js) : modèle entraîné sur des dizaines de milliers de récitations, sur l'appareil ---------- */
const AS = { w: null, state: "off", loaded: 0, total: 0, err: "", step: "" };
const asrReady = () => AS.state === "ready";
const awCache = new Map(); // "sourate:verset" -> mots du verset tels que le modèle les connaît
function asrInit() {
  if (AS.w) return;
  try { AS.w = new Worker("reco.js?v=21", { type: "module" }); }
  catch (e) { AS.state = "error"; AS.err = "ce navigateur ne permet pas la reconnaissance vocale"; asrUi(); return; }
  AS.state = "loading"; AS.loaded = 0; AS.total = 0; AS.step = ""; asrUi();
  // le son part directement du fil d'analyse vers la reconnaissance, sans passer par l'écran
  const ch = new MessageChannel();
  worker.postMessage({ t: "asrPort", port: ch.port1 }, [ch.port1]);
  AS.w.postMessage({ t: "port", port: ch.port2 }, [ch.port2]);
  AS.w.onmessage = e => onReco(e.data);
  AS.w.onerror = ev => { if (AS.state === "ready") return; AS.state = "error"; AS.err = (ev && ev.message) || "chargement impossible"; if (AS.w) AS.w.terminate(); AS.w = null; asrUi(); };
  AS.w.postMessage({ t: "init", ortUrl: window.__RIHAL_ORT_URL || null });
}
function asrOff() { if (AS.w) AS.w.terminate(); AS.w = null; AS.state = "off"; worker.postMessage({ t: "asrPort" }); }
function recoHint(s, vi) { if (AS.w) AS.w.postMessage({ t: "hint", s: s || 0, a: (vi || 0) + 1 }); }
function onReco(m) {
  if (m.t === "progress") { AS.loaded = m.loaded; AS.total = m.total; AS.step = m.step || ""; asrUi(); return; }
  if (m.t === "ready") { AS.state = "ready"; VX.voice = m.voice || null; asrUi(); vxCard(); sendLevel(); for (const k of refX.keys()) sendRef(k); if (!$("voix").hidden) renderVoix(); return; }
  if (m.t && m.t.startsWith("cal")) { vxOnReco(m); return; }
  if (m.t === "error") { asrOff(); AS.state = "error"; AS.err = m.msg; asrUi(); return; }
  if (m.t === "perf") { AS.speed = m.x; asrUi(); return; }
  if (m.t === "slow") { if (rec) setStatus("Ta tablette a du mal à suivre la reconnaissance : je me recale sur le son récent.", "court"); return; }
  if (m.t === "fail") { if (rec && rec.scanning) scanFail("La reconnaissance vocale s'est arrêtée (" + m.msg + ")."); return; }
  if (m.t === "ended") { AS.ended = m.gen; return; } // elle a fini d'écouter une récitation (toutes ses analyses sont arrivées)
  if (m.aw && m.aw.length) awCache.set(m.s + ":" + m.a, m.aw);
  if (m.t === "diag") { onDiag(m); return; }
  if (m.t === "slip") { onSlip(m); return; }
  if (m.t === "skipv") { if (S && S.id === m.s && !calibMode) markSkipped(m.from - 1, m.to - 1); return; }
  if (!rec) return;
  if (m.t === "loc") onLocated(m);
  else if (m.t === "pos") onRecoPos(m);
}
const mb = n => Math.round(n / 1e6);
function asrUi() {
  const box = $("asrCard"); if (!box) return;
  box.textContent = "";
  const t = el("div", "asr-t");
  t.appendChild(el("b", null, "Reconnaissance automatique"));
  const sub = el("span");
  const acts = el("div", "acts");
  if (AS.state === "ready") {
    sub.textContent = "Prête ✓ — appuie sur « Réciter » ou sur le micro : Rihal trouve la sourate et le verset, puis te suit mot à mot." + (AS.speed ? ` (Calcul ${AS.speed}× plus rapide que ta voix sur cet appareil.)` : "");
    const off = el("button", "btn ghost", "Désactiver"); off.onclick = () => { saveSettings({ asr: false }); asrOff(); asrUi(); }; acts.appendChild(off);
  } else if (AS.state === "loading") {
    sub.textContent = AS.step === "engine" ? "Mise en route du moteur de reconnaissance…" : AS.total ? `Téléchargement du modèle : ${mb(AS.loaded)} / ${mb(AS.total)} Mo. Laisse la page ouverte, ça ne se fait qu'une fois.` : "Préparation du modèle…";
    const bar = el("div", "h-prog"); const f = el("i"); f.style.width = (AS.total ? Math.max(2, AS.loaded / AS.total * 100) : 3).toFixed(1) + "%"; bar.appendChild(f); t.appendChild(sub); t.appendChild(bar);
    box.appendChild(t); updateAutoBtn(); return;
  } else if (AS.state === "error") {
    sub.textContent = "Le modèle n'a pas pu se charger (" + AS.err + "). Vérifie ta connexion et réessaie. Le reste de l'application fonctionne normalement.";
    const b = el("button", "btn primary", "Réessayer"); b.onclick = () => { AS.state = "off"; asrInit(); }; acts.appendChild(b);
  } else {
    sub.textContent = "Récite sans rien choisir : Rihal reconnaît la sourate, le verset et le mot, puis vérifie en continu qu'il te suit bien. Tout se passe sur ta tablette. Un seul téléchargement d'environ 85 Mo (Wi-Fi conseillé).";
    const b = el("button", "btn primary", "Activer"); b.onclick = enableAsr; acts.appendChild(b);
  }
  t.appendChild(sub); box.appendChild(t); box.appendChild(acts);
  box.classList.toggle("done", AS.state === "ready");
  updateAutoBtn();
}
function enableAsr() { saveSettings({ asr: true }); asrInit(); asrUi(); }
function openAsrSheet() {
  const body = openSheet("Réciter sans choisir");
  body.appendChild(el("p", "fix", "Pour reconnaître tout seul la sourate et le verset, Rihal utilise un modèle de reconnaissance entraîné sur des dizaines de milliers de récitations : récitateurs connus, mais aussi débutants enregistrés au téléphone. Il fonctionne directement sur ta tablette, sans envoyer ta voix sur internet."));
  body.appendChild(el("p", "fix", AS.state === "loading" ? "Il est en cours de téléchargement : tu peux suivre l'avancement sur l'accueil." : "Il faut le télécharger une seule fois (environ 85 Mo, Wi-Fi conseillé). Ensuite, il marche même hors connexion."));
  body.appendChild(el("p", "h-note", "Modèle : Quran-Lab, affiné par le projet libre Tilawa (licence NPL-1.2, usage gratuit)."));
  if (AS.state !== "loading") { const b = el("button", "btn primary", AS.state === "error" ? "Réessayer le téléchargement" : "Télécharger et activer"); b.onclick = () => { closeSheet(); if (AS.state === "error") AS.state = "off"; enableAsr(); }; body.appendChild(b); }
}
function updateAutoBtn() {
  const s = $("autoSub"); if (!s) return;
  s.textContent = asrReady() ? "Appuie et récite : Rihal trouve la sourate et le verset." : AS.state === "loading" ? "Préparation de la reconnaissance vocale…" : "Active la reconnaissance automatique pour réciter sans choisir.";
}

/* ---------- navigation : 4 onglets (Coran, Mémoriser, Arabe, Réglages) ; la lecture s'ouvre par-dessus ---------- */
const TABS = { "": "home", "#": "home", "#hifz": "memo", "#objectif": "memo", "#arabe": "arabe", "#reglages": "reglages" };
const TAB_NAME = { home: "Coran", memo: "Mémoriser", arabe: "Arabe", reglages: "Réglages" };
let lastTab = "";
function tabbar(show, tab) { $("tabbar").hidden = !show; document.querySelectorAll("#tabbar .tab").forEach(t => t.classList.toggle("on", t.dataset.tab === tab)); }
function route() {
  logFree();
  const h = location.hash, m = h.match(/^#s(\d+)$/);
  ["home", "memo", "arabe", "reglages", "voix"].forEach(id => { $(id).hidden = true; });
  if (VX.on && h !== "#voix") vxPause();
  if (m) { tabbar(false); $("backLbl").textContent = TAB_NAME[TABS[lastTab] || "home"]; openSurah(+m[1]); }
  else if (h === "#etalonnage") { tabbar(false); $("backLbl").textContent = "Réglages"; lastTab = "#reglages"; pendingH = null; openSurah(1, true); }
  else {
    stopAll(); S = null; H = null; calibMode = false; $("surah").hidden = true; $("dock").hidden = true; closeSheet(); $("hifzBar").hidden = true;
    if (h === "#voix") { tabbar(false); $("voix").hidden = false; renderVoix(); }
    else {
      const tab = /^#arabe\b/.test(h) ? "arabe" : TABS[h] || "home";
      lastTab = h in TABS || tab === "arabe" ? h : "";
      tabbar(true, tab); $(tab).hidden = false;
      if (tab === "memo") {
        const k = h === "#objectif" ? "objectif" : "hifz";
        document.querySelectorAll("#memoSeg button").forEach(b => b.classList.toggle("on", b.dataset.k === k));
        $("hifz").hidden = k !== "hifz"; $("objectif").hidden = k !== "objectif";
        if (k === "hifz") renderHifz(); else { objDraft = null; renderObjectif(); }
      } else if (tab === "arabe") { if (window.renderArabe) window.renderArabe(); }
      else if (tab === "reglages") renderReglages();
      else renderHome();
    }
    window.scrollTo(0, 0);
  }
}
document.querySelectorAll("#memoSeg button").forEach(b => b.addEventListener("click", () => { location.hash = b.dataset.k; }));

$("q").addEventListener("input", renderHome);
$("back").addEventListener("click", () => { location.hash = lastTab || ""; });
$("calibBtn").addEventListener("click", () => { location.hash = "etalonnage"; });
$("pages").addEventListener("click", e => {
  const ve = e.target.closest(".ve");
  if (ve) { const vi = +ve.dataset.v; if (results[vi]) openVerse(vi); else if (rec) worker.postMessage({ t: "goto", i: vi, w: 0 }); else selectVerse(vi); return; }
  const w = e.target.closest(".w");
  if (!w) return;
  // mot marqué (erreur) : on montre ce qui ne va pas sur ce mot
  if (/\bk-(court|long|diff)\b/.test(w.className) && !(H && H.step === 2 && !w.classList.contains("done"))) { openWord(+w.dataset.v, +w.dataset.w); return; }
  if (H && H.step === 2 && !w.classList.contains("done") && !w.classList.contains("on") && !w.classList.contains("peek") && inRange(+w.dataset.v)) {
    w.classList.add("peek"); H.hints.add(w.dataset.v + ":" + w.dataset.w);
    if (!rec) return;
  }
  if (rec && !(calibMode && !rec.calibGo)) { worker.postMessage({ t: "goto", i: +w.dataset.v, w: +w.dataset.w }); return; }
  if (!listen && !calibMode) { selectVerse(+w.dataset.v); setStatus(`Départ : verset ${S.v[+w.dataset.v].n}. Touche le micro ou Écouter.`); }
});
$("mic").addEventListener("click", () => {
  if (H && H.mode === "verset") { if (rec) { H.auto = false; stopRec(); } else lvManual(); return; }
  rec ? stopRec() : startRec();
});
$("autoBtn").addEventListener("click", startAuto);
$("listen").addEventListener("click", () => {
  if (listen) { if (H && H.mode === "verset") H.auto = false; stopListen(); return; }
  if (!S) return;
  if (H && H.mode === "verset") { H.auto = false; playFrom(H.link, { rec: lvNextRec(), to: H.from }); return; }
  playFrom(H ? (cur >= H.from && cur <= H.to ? cur : H.from) : cur);
});
$("learnBtn").addEventListener("click", () => { if (!S || calibMode) return; if (H && H.mode === "verset") lvExit(); else if (!H) startLearn(cur); });
$("report").addEventListener("click", openReport);
$("meanBtn").addEventListener("click", () => openMeaning(cur));
$("tjBtn").addEventListener("click", () => { saveSettings({ tajweed: !settings().tajweed }); applyTajweed(); });
$("tjLegend").addEventListener("click", openTjLegend);
$("repBtn").addEventListener("click", openRep);
$("restart").addEventListener("click", () => { if (rec) worker.postMessage({ t: "restart" }); });
$("recBtn").addEventListener("click", openRecPicker);
$("recSel").addEventListener("change", e => { saveSettings({ rec: +e.target.value }); prep.clear(); });
$("multi").addEventListener("change", e => { saveSettings({ multi: e.target.checked }); });
$("sheetClose").addEventListener("click", closeSheet);
$("sheet").addEventListener("click", e => { if (e.target === $("sheet")) closeSheet(); });
document.addEventListener("keydown", e => { if (e.key === "Escape") closeSheet(); });
window.addEventListener("hashchange", route);

// v15 : la reconnaissance (et la mesure des madds sur ta voix) sert à tout : on l'active pour tout le monde, une fois
if (!store.get("asrV15", false)) { store.set("asrV15", true); saveSettings({ asr: true }); }
if (settings().asr || window.__RIHAL_ORT_URL) asrInit(); else asrUi();
loadChapters().then(c => {
  chapters = c || COUNTS.map((n, i) => ({ id: i + 1, n: "Sourate " + (i + 1), a: "", fr: "", c: n }));
  if (!c) setTimeout(() => { const g = $("grid"); if (g) g.prepend(el("p", "empty", "Noms des sourates indisponibles hors ligne pour l'instant.")); }, 0);
  route();
});
/* ---------- voyelles, lettres, mots : ce que la reconnaissance a entendu ---------- */
const asrDiag = {}; // indice du verset -> { words: mots avec un écart sûr, dur: durées mesurées sur ta voix }
const viOf = (s, a) => S ? S.v.findIndex(V => V.k === pad3(s) + pad3(a)) : -1;
// signes d'arrêt du mushaf sur un mot affiché : ۘ obligatoire, ۙ interdit, ۚ ۖ ۗ ۛ permis, ۜ petite pause (sakta)
function waqfMark(vi, w) {
  const W = S.v[vi].w, t = W[w] ? W[w][0] : "", m = t.match(/[\u06D6-\u06DC]/);
  if (m) return m[0];
  const nx = W[w + 1] ? W[w + 1][0] : ""; // (texte de secours : le signe peut être un « mot » à part)
  const m2 = nx && /^[\s\u06D6-\u06DC]+$/.test(nx) ? nx.match(/[\u06D6-\u06DC]/) : null;
  return m2 ? m2[0] : "";
}
// arrêts : le silence entre deux mots (mesuré sur ta voix) jugé avec les signes du mushaf et la nature du mot
// pz : [[mot (modèle), silence en trames de 40 ms, reprise en arrière ?, mot qui annonce une suite ?], …]
function waqfWords(vi, pz, W) {
  const out = [];
  for (const [w, sil, rep, bound] of pz || []) {
    const dw = W(w); if (!S.v[vi].w[dw] || dw >= S.v[vi].w.length - 1) continue;
    const mk = waqfMark(vi, dw);
    let sub = null;
    if (mk === "ۘ" && sil < 4) sub = "lazim";
    else if (sil >= 9 && !rep && mk === "ۙ") sub = "la";
    else if (sil >= 9 && !rep && !mk && bound) sub = "lie";
    if (sub) out.push({ w: dw, text: S.v[vi].w[dw][0].replace(/\s*[\u06D6-\u06DC]/g, ""), items: [{ kind: "arret", sub, sil: Math.round(sil * 4) / 100 }] });
  }
  return out;
}
const MEMO = new Set(["oubli", "change", "ajout", "ordre", "debut-oublie", "fin", "fin-oubliee", "mutashabih", "glisse", "verset-saute"]);
const isMemoZ = z => !!z && (!!z.alt || z.items.some(i => MEMO.has(i.kind)));
// erreur de mémoire (mot, début, fin, passage, verset) ou seulement de prononciation / tajwid ?
const isMemo = it => it.kind === "diff" && (!it.asr || isMemoZ(it.asr));
// verset sans correction du suivi au son (sauté, ou quitté trop tôt) : une fiche à lui, pour y marquer les erreurs
function stubResult(vi, heard) {
  if (results[vi]) { if (heard && results[vi].stub) { results[vi].stub = false; results[vi].asrOnly = true; } return results[vi]; }
  results[vi] = { items: [], base: [], refBuf: bufs.get(keyOf(vi)) || null, usrBuf: usrBufs[vi] || null, recName: recInfo(settings().rec).short, nRefs: 1, tempo: 1, stub: !heard, asrOnly: !!heard };
  return results[vi];
}
function onDiag(m) {
  if (!S) return;
  const vi = viOf(m.s, m.a); if (vi < 0) return;
  // l'analyse vient-elle de la dernière récitation ? (celle du dernier verset arrive juste après la fermeture du micro)
  const fresh = m.gen == null ? !!rec : m.gen === recGen;
  if (H && !fresh) return; // apprentissage : chaque récitation est jugée à neuf, une analyse d'avant arrivée en retard ne compte pas
  // les mots du modèle et ceux affichés (quran.com) peuvent être découpés un peu différemment : on les relie
  const mp = m.aw && m.aw.length && window.RihalSearch ? RihalSearch.mapWord(m.aw, S.v[vi].w.map(x => x[0]), "all") : null;
  const W = w => mp ? (mp[Math.min(w, mp.length - 1)] ?? w) : w;
  let words = (m.words || []).map(z => ({ ...z, w: W(z.w) }));
  for (const z of waqfWords(vi, m.pz, W)) { const ex = words.find(q => q.w === z.w); if (ex) ex.items.push(...z.items); else words.push(z); }
  let dur = m.dur ? m.dur.map(x => ({ ...x, w: W(x.w) })) : null;
  // cette tentative ne couvre qu'une partie du verset (il a repris au milieu) : on garde ce qui avait été vu ailleurs
  const prev = asrDiag[vi];
  if (prev && m.range) {
    const lo = W(m.range[0]), hi = W(m.range[1]), out = x => x.w < lo || x.w > hi;
    words = words.concat(prev.words.filter(z => out(z) && !z.items.some(i => i.kind === "verset-saute")));
    if (prev.dur) dur = (dur || []).concat(prev.dur.filter(out));
  }
  words.sort((p, q) => p.w - q.w);
  // les mots du verset que la reconnaissance a entendus dans cette récitation (réunis s'il a repris au milieu du verset)
  let span = m.range ? [W(m.range[0]), W(m.range[1])] : null;
  if (span && prev && prev.span && m.gen != null && prev.gen === m.gen && span[0] <= prev.span[1] + 1 && prev.span[0] <= span[1] + 1) span = [Math.min(span[0], prev.span[0]), Math.max(span[1], prev.span[1])];
  asrDiag[vi] = { words, dur, ref: !!m.ref || !!(prev && prev.ref), tempo: m.tempo || (prev && prev.tempo) || null, t: Date.now(), gen: m.gen, span };
  keepVoice(vi, m.audio, W);
  // une erreur de mémoire sur un verset que le suivi au son n'a pas corrigé : on lui fait une fiche pour la montrer
  // (la reconnaissance mène le suivi : ce qu'elle a repéré sur un verset s'affiche même sans le suivi au son ; si elle a
  // entendu presque tout le verset, il compte comme récité — même si son avis arrive une fois le micro fermé, ce qui est
  // toujours le cas pour le dernier verset d'une récitation : avant, il était alors compté « pas entendu »)
  const heard = !!span && (span[1] - span[0] + 1) / Math.max(1, S.v[vi].w.length) >= 0.8;
  if ((!results[vi] || results[vi].stub) && (words.length || (dur && dur.some(x => x.verdict !== "ok" && x.sure)) || heard) && !calibMode && !(H && !inRange(vi))) { stubResult(vi, heard); updateProg(); }
  if (results[vi]) { mergeAsr(vi); markVerse(vi); noteVerse(vi); }
}
// glissement : il récitait un verset et a continué avec la suite d'un verset qui lui ressemble
function onSlip(m) {
  if (!S || calibMode) return;
  if (rec) rec.slipAt = Date.now();
  const vi = viOf(m.s, m.a); if (vi < 0 || (H && !inRange(vi))) return;
  const where = m.to.s === m.s ? `le verset ${m.to.a}` : `${surName(m.to.s)}, verset ${m.to.a}`;
  setStatus(m.after ? `Attention : après le verset ${S.v[vi].n}, tu as enchaîné sur la suite de ${where}, qui lui ressemble.` : `Attention : après « ${m.shared} », tu es parti sur ${where} (verset qui ressemble). Ici, la suite est « ${m.expected} ».`, "court");
}
// verset(s) sauté(s) : de l'indice i0 à i1 (versets affichés)
function markSkipped(i0, i1) {
  if (!S) return;
  const done = [];
  for (let vi = Math.max(0, i0); vi <= Math.min(S.v.length - 1, i1); vi++) {
    if (H && !inRange(vi)) continue;
    const z = { w: 0, text: S.v[vi].w[0] ? S.v[vi].w[0][0] : "", changed: true, memo: true, items: [{ kind: "verset-saute" }] };
    asrDiag[vi] = { words: [z].concat(asrDiag[vi] ? asrDiag[vi].words.filter(q => q.w !== 0) : []), dur: asrDiag[vi] ? asrDiag[vi].dur : null };
    stubResult(vi); mergeAsr(vi); markVerse(vi); noteVerse(vi); updateProg();
    done.push(S.v[vi].n);
  }
  if (done.length) setStatus(done.length > 1 ? `Tu as sauté les versets ${done[0]} à ${done[done.length - 1]} : je te suis, ils sont marqués à revoir.` : `Tu as sauté le verset ${done[0]} : je te suis, il est marqué à revoir.`, "court");
}
const TYPE_OF = x => x.kind === "ghunna" ? "ghunna" : x.end ? "arid" : x.exp >= 6 ? "lazim" : x.exp >= 4 ? "muttasil" : "tabii";
// Raisonnement « à la Tarteel » : un madd n'est faux que si la mesure sur TA voix (à ton rythme) le dit nettement.
// - mesure sur ta voix « juste » → juste, même si la comparaison au récitateur hésitait ;
// - mesure « faux » + récitateur d'accord → faux ; mesure « faux » seule → seulement si l'écart est net ;
// - pas de mesure possible sur ce madd → on ne garde que les écarts énormes vus par la comparaison au récitateur.
function mergeAsr(vi) {
  const res = results[vi], d = asrDiag[vi];
  if (!res) return;
  const base = (res.base || res.items).map(x => ({ ...x }));
  let items = base;
  if (d && d.dur) {
    res.voice = true;
    const isM = it => it.mi != null && it.mi < 1000 && !["extra", "diff", "gen"].includes(it.type);
    const used = new Set();
    const words = [...new Set(items.filter(isM).map(it => it.w))];
    for (const w of words) {
      const E = items.filter(it => isM(it) && it.w === w).sort((a, b) => (a.li ?? 0) - (b.li ?? 0) || (a.ref ? a.ref[0] : 0) - (b.ref ? b.ref[0] : 0));
      const A = d.dur.filter(x => x.kind === "madd" && x.w === w);
      E.forEach((it, i) => {
        const j = A.length === E.length ? i : A.length ? Math.round(i * (A.length - 1) / Math.max(1, E.length - 1)) : -1;
        const a = j >= 0 ? A[j] : null;
        if (!a || used.has(a)) {
          if (it.kind === "court" || it.kind === "long") { const big = it.kind === "court" ? it.ratio < 0.45 : it.ratio > 2.2; if (!big) it.kind = "ok"; }
          return;
        }
        used.add(a);
        let kind = "ok";
        if (a.verdict !== "ok") kind = a.verdict === it.kind || a.sure ? a.verdict : "ok";
        Object.assign(it, { kind, got: a.got, exp: it.type === "arid" ? Math.max(2, Math.min(6, Math.round(a.got / 2) * 2)) : a.exp, voice: true, ...(a.refGot != null ? { refGot: a.refGot } : {}) });
        if (it.type === "arid" && kind === "court") it.exp = 2;
      });
    }
    // madd ou ghunna repéré seulement par la mesure sur ta voix (le récitateur n'a pas pu être aligné ici) : écart net seulement
    d.dur.forEach((a, k) => {
      if (used.has(a) || a.verdict === "ok" || (!a.sure && a.kind !== "ghunna")) return;
      const type = TYPE_OF(a);
      items.push({ w: a.w, type, kind: a.verdict, exp: type === "arid" ? 2 : a.exp, got: a.got, mi: 2000 + k, voice: true, syl: null, ...(a.refGot != null ? { refGot: a.refGot } : {}) });
    });
    // voyelle courte « tenue » : la mesure sur ta voix n'a rien vu d'anormal → fausse alerte
    items = items.filter(it => it.type !== "extra");
  } else if (asrReady()) {
    // pas encore assez de voix pour connaître ton rythme (tout début) : seulement les écarts énormes
    for (const it of items) if ((it.kind === "court" || it.kind === "long") && it.ratio != null && !(it.kind === "court" ? it.ratio < 0.45 : it.ratio > 2.2)) it.kind = "ok";
  }
  if (d) {
    const W = d.words;
    items = items.filter(it => it.type !== "asr");
    // la reconnaissance a écouté tout le verset : un « mot à revoir » qu'elle n'a pas entendu de travers était une fausse alerte
    items = items.filter(it => !(it.kind === "diff" && !W.some(z => z.w === it.w)));
    for (const z of W) {
      const ex = items.find(it => it.w === z.w && it.kind === "diff");
      if (ex) { ex.asr = z; continue; }
      items.push({ w: z.w, kind: "diff", type: "asr", asr: z, mi: 1000 + z.w });
    }
  }
  items.sort((a, b) => a.w - b.w || (a.ref ? a.ref[0] : 0) - (b.ref ? b.ref[0] : 0));
  res.items = items;
}
const VNAME = { "َ": "fatha (a)", "ُ": "damma (ou)", "ِ": "kasra (i)", "": "soukoun (pas de voyelle)" };
const fmtX = x => String(Math.round(x * 10) / 10).replace(".", ",");
const syl = (letter, v) => letter + (v || "ْ");
const whereOf = src => !src ? "" : src.s === (S && S.id) ? `le verset ${src.a}` : `${surName(src.s)}, verset ${src.a}`;
const fromOf = src => !src ? "" : src.s === (S && S.id) ? `du verset ${src.a}` : `de ${surName(src.s)}, verset ${src.a}`;
const ARRET = { lazim: "Arrêt obligatoire non fait", la: "Arrêt déconseillé (لا)", lie: "Arrêt mal placé" };
function asrHead(z) {
  const it0 = z.items[0] || {};
  const top = { glisse: it0.after ? "Suite d'un autre verset" : "Glissement vers un verset qui ressemble", "verset-saute": "Verset sauté", mutashabih: it0.omission ? "Mots sautés (verset qui ressemble)" : "Passage d'un verset qui ressemble", fin: "Fin du verset changée", "fin-oubliee": "Fin du verset oubliée", "debut-oublie": "Début du verset oublié", ordre: "Mots dans le désordre" }[it0.kind];
  if (top) return top;
  if (z.alt) return "Un autre mot";
  if (z.items.every(it => it.kind === "oubli")) return z.items[0].part === "fin-oubliee" ? "Fin du verset oubliée" : z.items[0].part === "debut-oublie" ? "Début du verset oublié" : "Mot oublié";
  const it = z.items.find(i => !i.weak) || z.items[0];
  if (it.kind === "change") return it.start ? "Début du verset changé" : "Mot changé";
  if (it.kind === "lettre" && it.missing) return it.start ? "Petit mot de liaison oublié" : it.nun ? (it.tanwin ? "Tanwin oublié" : "Nûn oublié") : it.throat ? "Lettre de la gorge avalée" : "Lettre oubliée";
  if (it.kind === "voyelle" && it.qalqala) return "Voyelle ajoutée (qalqala)";
  if (it.kind === "allonge") return "Voyelle brève allongée";
  if (it.kind === "chadda" && it.short) return "Chadda trop brève";
  if (it.kind === "arret") return ARRET[it.sub] || "Arrêt";
  return { voyelle: "Voyelle changée", lettre: it.twin ? "Lettres qui se ressemblent" : "Lettre changée", ajout: "Mot en trop", hamza: "Hamza pas prononcée", idgham: "Tanwin : idghâm oublié", chadda: "Chadda / liaison", lam: "Lâm solaire prononcé", wasl: "Hamzat al-wasl prononcée", ikhfa: "Ikhfâ' : nûn trop net", iqlab: "Iqlâb oublié", izhar: "Izhâr : nûn à dire net", coupure: "Coupure au milieu d'un mot" }[it.kind] || "Mot à revoir";
}
function asrLine(z) {
  const it0 = z.items[0] || {};
  switch (it0.kind) {
    case "glisse": return it0.after ? `Après la fin de ce verset (« ${it0.shared} »), tu as enchaîné sur « ${it0.said} » (${whereOf(it0.to)}) au lieu du verset suivant.` : `Après « ${it0.shared} », tu as continué avec « ${it0.said} » (${whereOf(it0.to)}) au lieu de « ${it0.expected} ».`;
    case "verset-saute": return "Tu es passé du verset d'avant au verset d'après : celui-ci n'a pas été récité.";
    case "mutashabih": return it0.omission ? `Tu as sauté « ${it0.expected} », comme dans ${whereOf(it0.src)}, qui ressemble à ce verset.` : `Tu as dit « ${it0.src.text} » (comme dans ${whereOf(it0.src)}) au lieu de « ${it0.expected} ».`;
    case "fin": return it0.src ? `Tu as fini par « ${it0.heard} » (la fin ${fromOf(it0.src)}) au lieu de « ${it0.expected} ».` : `Tu as fini par « ${it0.heard} » au lieu de « ${it0.expected} ».`;
    case "fin-oubliee": return `Tu es passé au verset suivant sans dire la fin : « ${it0.expected} ».`;
    case "debut-oublie": return `Le verset commence par « ${it0.expected} » : je ne l'ai pas entendu.`;
    case "ordre": return it0.before ? `« ${it0.expected} » a été dit plus tôt, avant « ${it0.before} » : ce n'est pas l'ordre du texte.` : `« ${it0.expected} » n'a pas été dit à sa place : ce n'est pas l'ordre du texte.`;
  }
  const sp = z.items.find(it => ["change", "ajout", "hamza", "idgham", "chadda", "allonge", "lam", "wasl", "ikhfa", "iqlab", "izhar", "coupure", "arret"].includes(it.kind) || it.missing || it.twin || it.qalqala);
  if (sp && sp.kind === "change") return sp.word ? `Tu as dit « ${sp.word} » au lieu de « ${z.text} ».` : sp.start ? `Au début du verset, tu as dit « ${sp.heard} » au lieu de « ${sp.expected} »${sp.src ? ` : c'est le début ${fromOf(sp.src)}` : " : c'est le début d'un verset qui ressemble"}.` : `Dans « ${z.text} », tu as dit « ${sp.heard} » au lieu de « ${sp.expected} ».`;
  if (sp && sp.kind === "chadda") return sp.short ? `Dans « ${z.text} », la lettre doublée « ${sp.expected} » passe trop vite : ${recInfo(settings().rec).short} la tient environ ${fmtX(1 / Math.max(0.1, sp.short))} fois plus longtemps (à ton rythme).` : `Dans « ${z.text} », la lettre doublée « ${sp.expected} » a été dite simple (« ${sp.heard} ») : la liaison n'est pas faite.`;
  if (sp && sp.kind === "allonge") return `Dans « ${z.text} », la voyelle brève de « ${sp.expected} » est traînée${sp.times ? ` (environ ${fmtX(sp.times)} fois plus longue que chez ${recInfo(settings().rec).short}, à ton rythme)` : ""} : elle ne dure qu'un temps.`;
  if (sp && sp.twin) return `Dans « ${z.text} », j'ai entendu « ${sp.heard} » au lieu de « ${sp.expected} » : deux lettres qui se ressemblent.`;
  if (sp && sp.kind === "ajout") return sp.start ? `Avant « ${z.text} », j'ai entendu « ${sp.heard} », qui n'est pas dans le texte (souvent un « وَ » ou un « فَ » en trop).` : `Après « ${z.text} », j'ai entendu « ${sp.heard} », qui n'est pas dans le texte (mot ajouté, ou venu d'un autre passage).`;
  if (sp && sp.kind === "hamza") return `Dans « ${z.text} », la hamza (ء) ne s'entend pas : elle doit être nette, comme un petit coup de glotte.`;
  if (sp && sp.kind === "idgham") return `Avant « ${z.text} », tu as prononcé le n du tanwin (ou du nûn) : ici il se fond dans la lettre qui suit (idghâm).`;
  if (sp && sp.kind === "lam") return `Dans « ${z.text} », le lâm de l'article est prononcé : devant une lettre solaire, il ne se dit pas (la lettre qui suit est doublée).`;
  if (sp && sp.kind === "wasl") return `« ${z.text} » commence par une hamzat al-wasl (ٱ) : quand on enchaîne, elle ne se prononce pas.`;
  if (sp && sp.kind === "ikhfa") return `Dans « ${z.text} », le nûn est caché (ikhfâ') : je l'ai entendu net, avec la langue.`;
  if (sp && sp.kind === "iqlab") return `Dans « ${z.text} », le nûn devant ب devient un mîm (iqlâb) : j'ai entendu un n.`;
  if (sp && sp.kind === "izhar") return `Dans « ${z.text} », le nûn doit être net (izhâr) devant une lettre de la gorge : il a été dit dans le nez.`;
  if (sp && sp.kind === "coupure") return `Tu as fait une pause (${String(sp.sil).replace(".", ",")} s) au milieu de « ${z.text} ».`;
  if (sp && sp.kind === "arret") return sp.sub === "lazim" ? `Le signe ۘ impose de s'arrêter après « ${z.text} » : tu as enchaîné.` : sp.sub === "la" ? `Tu t'es arrêté après « ${z.text} », où le signe لا déconseille l'arrêt, puis tu as repris au mot suivant.` : `Tu t'es arrêté après « ${z.text} », qui annonce une suite (préposition, particule, relatif…), puis tu as repris au mot suivant.`;
  if (sp && sp.missing) return sp.start ? `Au début de « ${z.text} », je n'ai pas entendu « ${sp.expected} ».` : sp.nun ? `À la fin de « ${z.text} », le ${sp.tanwin ? "tanwin" : "nûn"} (le « n ») ne s'entend pas.` : `Dans « ${z.text} », je n'ai pas entendu « ${sp.expected} ».`;
  if (sp && sp.qalqala) return `Dans « ${z.text} », la lettre ${sp.letter} a un soukoun : tu y as ajouté une voyelle (${VNAME[sp.to] || sp.to}). La qalqala n'est qu'un petit rebond.`;
  const om = z.items.filter(it => it.kind === "oubli").map(it => it.expected).join("");
  if (z.items.every(it => it.kind === "oubli")) return `Je n'ai pas entendu ce mot : « ${z.text} ».`;
  const parts = z.items.filter(it => !it.weak).slice(0, 3).map(it => it.kind === "voyelle" ? `sur la lettre ${it.letter}, tu as dit ${VNAME[it.to] || it.to} au lieu de ${VNAME[it.from] || it.from}` : it.kind === "lettre" ? `j'ai entendu « ${it.heard} » au lieu de « ${it.expected} »` : "");
  if (om) parts.push(`il manque « ${om} »`);
  let t = parts.filter(Boolean).join(" ; ");
  t = t ? t[0].toUpperCase() + t.slice(1) + "." : "Ce mot ne correspond pas au texte.";
  if (z.alt) t = `Tu as dit « ${z.alt.text} » au lieu de « ${z.text} ». ` + t;
  return t;
}
const TWIN_TIP = { "ح": "ح vient du milieu de la gorge, souffle serré ; ه du fond de la gorge, souffle léger ; خ racle (comme le j espagnol).", "ه": "ه du fond de la gorge, souffle léger ; ح du milieu de la gorge, serré.", "خ": "خ racle en haut de la gorge ; ح ne racle pas ; غ est sa version sonore.", "ع": "ع se serre au milieu de la gorge, avec la voix ; ء est un simple coup de glotte.", "ء": "ء est un coup de glotte bref ; ع se serre au milieu de la gorge.", "ص": "ص est emphatique (langue en cuillère, son plein) ; س est fin.", "س": "س est fin ; ص est emphatique, son plein.", "ض": "ض : le côté de la langue contre les molaires, son plein ; د est léger, au bout de la langue.", "د": "د léger, bout de la langue ; ض emphatique.", "ظ": "ظ : bout de la langue entre les dents, emphatique ; ذ est fin ; ز sans les dents.", "ذ": "ذ : bout de la langue entre les dents, fin ; ز sans les dents ; ظ emphatique.", "ز": "ز : la langue derrière les dents ; ذ entre les dents.", "ط": "ط est emphatique et rebondit (qalqala) ; ت est léger.", "ت": "ت est léger ; ط est emphatique.", "ق": "ق du fond de la bouche, contre la luette, et rebondit ; ك plus en avant.", "ك": "ك plus en avant ; ق tout au fond, contre la luette.", "ث": "ث : la langue entre les dents ; س derrière les dents.", "غ": "غ gargarise en haut de la gorge, avec la voix ; خ sans la voix.", "ر": "ر se dit du bout de la langue, qui frappe juste derrière les dents (r roulé) : pas au fond de la gorge comme le « r » français, qui sonne comme غ." };
function asrAdvice(z) {
  const it0 = z.items[0] || {};
  switch (it0.kind) {
    case "glisse": return `Les deux passages partagent « ${it0.shared} ». Repère ce qui vient juste après dans chacun${it0.expected ? ` (ici « ${it0.expected} », là-bas « ${it0.said} »)` : ""}, relis les deux versets côte à côte avec leur sens, puis récite ce verset en appuyant sur ce mot.`;
    case "verset-saute": return "Relie la fin du verset d'avant au début de celui-ci : récite les deux d'affilée plusieurs fois, en regardant le texte, puis de mémoire.";
    case "mutashabih": return "Ces deux versets se ressemblent (mutashâbihât) : compare-les côte à côte, souligne ce qui les distingue, et retiens-le avec le sens (bouton « Sens »).";
    case "fin": return "Les fins de versets se ressemblent souvent (عَلِيمٌ حَكِيمٌ، غَفُورٌ رَّحِيمٌ…). Elles résument le sens du verset : relis le sens pour savoir laquelle va ici, puis récite la fin avec le début du verset suivant.";
    case "fin-oubliee": return "Récite la fin de ce verset et le début du suivant d'affilée, plusieurs fois : c'est souvent à la jonction qu'on oublie.";
    case "debut-oublie": return "Le premier mot (souvent قُلْ، وَ، فَ، إِنَّ، ثُمَّ) se saute facilement : retiens-le attaché à la fin du verset d'avant.";
    case "ordre": return "Relis ce passage en suivant le texte des yeux : un verset qui ressemble a peut-être les mêmes mots dans un autre ordre. Récite-le trois fois dans le bon ordre.";
  }
  const sp = z.items.find(it => ["change", "ajout", "hamza", "idgham", "chadda", "allonge", "lam", "wasl", "ikhfa", "iqlab", "izhar", "coupure", "arret"].includes(it.kind) || it.twin || it.missing || it.qalqala);
  if (sp && sp.kind === "allonge") return "Une voyelle brève (fatha, damma, kasra) se dit d'un seul temps : enchaîne tout de suite sur la lettre suivante, sans traîner. Écoute le récitateur, puis redis le mot en gardant ce rythme léger.";
  if (sp && sp.kind === "change") return sp.start ? "Les débuts de versets qui se ressemblent (mutashâbihât) se mélangent facilement : retiens le premier mot de ce verset avec son sens, et relis les deux versets côte à côte." : "Relis ce mot avec le texte sous les yeux et son sens (bouton « Sens »), puis récite-le trois fois correctement.";
  if (sp && sp.kind === "chadda") return "Une lettre avec chadda se dit deux fois : tiens-la un instant avant la voyelle. Après un tanwin ou un nûn sâkin, ل et ر se doublent (idghâm) ; م et ن se doublent avec 2 temps de ghunna.";
  if (sp && sp.twin) { const c = (sp.expected || "").replace(/[ًٌٍَُِّْ]/g, "")[0]; return (TWIN_TIP[c] ? TWIN_TIP[c] + " " : "") + "Redis la syllabe lentement, puis le mot entier."; }
  if (sp && sp.kind === "ajout") return "Relis le passage avec le texte sous les yeux : ce mot n'y est pas. S'il vient d'un verset qui ressemble, compare les deux.";
  if (sp && sp.kind === "hamza") return "Arrête brièvement le souffle dans la gorge juste avant la voyelle, puis relâche : « ء ». Redis le mot lentement, puis normalement.";
  if (sp && sp.kind === "idgham") return "Tanwin ou nûn sâkin suivi de ل ou ر : on ne dit pas le n, on enchaîne directement sur la lettre doublée. Suivi de م ou ن : on garde le son dans le nez 2 temps (ghunna). Réécoute al-Husary sur ce passage.";
  if (sp && sp.kind === "lam") return "Lettres solaires (ت ث د ذ ر ز س ش ص ض ط ظ ل ن) : on saute le lâm de « ال » et on double la lettre qui suit — « ash-shams », pas « al-shams ».";
  if (sp && sp.kind === "wasl") return "La hamza de ٱ ne se dit qu'en commençant après un arrêt. Quand tu enchaînes, passe directement à la lettre suivante (« wal-ladhîna », pas « wa-al-ladhîna »).";
  if (sp && sp.kind === "ikhfa") return "Ikhfâ' : devant ces lettres, le nûn ne se prononce pas avec la langue. Garde le son dans le nez 2 temps, la bouche déjà placée pour la lettre suivante.";
  if (sp && sp.kind === "iqlab") return "Iqlâb : nûn sâkin ou tanwin devant ب → dis un « m » léger, lèvres fermées, avec la ghunna 2 temps.";
  if (sp && sp.kind === "izhar") return "Izhâr : devant ء ه ع ح غ خ, prononce le nûn clairement avec la langue, sans le tenir dans le nez.";
  if (sp && sp.kind === "coupure") return "On ne coupe jamais un mot. Si tu manques de souffle, arrête-toi à la fin d'un mot (de préférence à un signe d'arrêt), puis reprends un peu avant.";
  if (sp && sp.kind === "arret") return sp.sub === "lazim" ? "Arrêt obligatoire (waqf lâzim) : continuer changerait le sens. Marque l'arrêt, puis reprends au mot suivant." : "Si tu dois t'arrêter là (souffle), reprends un ou deux mots avant pour ne pas couper le sens. Mieux : arrête-toi aux signes ۚ ۖ ۗ ou en fin de verset.";
  if (sp && sp.missing) return sp.start ? "Ce petit mot (وَ « et », فَ « alors », بِ « par », لِ « pour »…) change le sens : dis-le nettement, attaché au mot qui suit." : sp.nun ? "Quand on enchaîne, le tanwin se prononce « n » (sauf idghâm, ikhfâ', iqlâb). Il ne tombe qu'à l'arrêt." : sp.throat ? (TWIN_TIP[(sp.expected || "")[0]] || "Les lettres de la gorge (ع ح ه خ غ) doivent toutes s'entendre.") + " Redis le mot lentement en appuyant sur cette lettre." : "Réécoute ce mot, puis redis-le lentement en suivant le texte des yeux.";
  if (sp && sp.qalqala) return "Lettres de qalqala (ق ط ب ج د) avec soukoun : fais rebondir le son, sans ajouter de voyelle.";
  if (z.alt) return `Ce mot que tu as dit existe ailleurs dans le Coran (${surName(z.alt.s)}, verset ${z.alt.a}) : attention à ne pas mélanger les deux passages. Relis le mot avec ses voyelles, puis réécoute le récitateur.`;
  const it = z.items.find(i => !i.weak) || z.items[0];
  if (it.kind === "voyelle") return `Regarde la voyelle au-dessus ou au-dessous du ${it.letter} : ${VNAME[it.from] || it.from}. Redis la syllabe lentement, puis le mot entier.`;
  return "Réécoute ce mot, puis redis-le lentement en suivant le texte des yeux.";
}
// le changement de sens que cause le mot dit à la place (d'après l'analyse grammaticale du Quranic Arabic Corpus)
const PRONOUN = { "1S": "je", "1P": "nous", "2MS": "tu (masc.)", "2FS": "tu (fém.)", "2D": "vous deux", "2MD": "vous deux", "2MP": "vous", "2FP": "vous (fém.)", "3MS": "il", "3FS": "elle", "3D": "eux deux", "3MD": "eux deux", "3FD": "elles deux", "3MP": "ils", "3FP": "elles" };
const TENSE = { PERF: "accompli (passé)", IMPF: "inaccompli (présent)", IMPV: "impératif" };
const CASEFR = { NOM: "nominatif (-u)", ACC: "accusatif (-a)", GEN: "génitif (-i)" };
function morphDiff(a, b) { // a : mot dit, b : mot attendu (chaînes « racine|lemme|nature|traits|préfixes|suffixes »)
  if (!a || !b) return [];
  const A = a.split("|"), B = b.split("|"), ta = new Set(A[3].split(",")), tb = new Set(B[3].split(","));
  const pick = (t, re) => [...t].find(x => re.test(x));
  const out = [];
  if (A[0] !== B[0]) out.push(A[0] ? `un autre mot (racine ${A[0].split("").join(" ")} au lieu de ${B[0] ? B[0].split("").join(" ") : "—"})` : "un autre mot");
  else {
    const pa = pick(ta, /^[123][MF]?[SDP]$/), pb = pick(tb, /^[123][MF]?[SDP]$/);
    if (pa && pb && pa !== pb) out.push(`« ${PRONOUN[pa] || pa} » au lieu de « ${PRONOUN[pb] || pb} »`);
    const xa = pick(ta, /^(PERF|IMPF|IMPV)$/), xb = pick(tb, /^(PERF|IMPF|IMPV)$/);
    if (xa && xb && xa !== xb) out.push(`${TENSE[xa]} au lieu de ${TENSE[xb]}`);
    if (ta.has("PASS") !== tb.has("PASS")) out.push(ta.has("PASS") ? "forme passive au lieu de l'active" : "forme active au lieu de la passive");
    const ca = pick(ta, /^(NOM|ACC|GEN)$/), cb = pick(tb, /^(NOM|ACC|GEN)$/);
    if (ca && cb && ca !== cb) out.push(`cas ${CASEFR[ca]} au lieu de ${CASEFR[cb]}`);
    if (A[4] !== B[4]) out.push(A[4] ? `préfixe ${A[4]} ajouté ou changé` : `préfixe ${B[4]} oublié`);
  }
  return out;
}
// ce qui a été dit et ce qu'il fallait dire (pour la fiche), et des remarques
function asrPairs(z) {
  const pairs = [], notes = [], two = (said, want) => pairs.push([said, want]);
  const it0 = z.items[0] || {};
  if (it0.kind === "glisse") two(it0.said, it0.expected || "(verset suivant)");
  else if (it0.kind === "mutashabih") two(it0.omission ? "—" : it0.src && it0.src.text, it0.expected);
  else if (it0.kind === "fin") two(it0.heard, it0.expected);
  else if (["fin-oubliee", "debut-oublie", "ordre"].includes(it0.kind)) two(null, it0.expected);
  else if (it0.kind === "verset-saute") return { pairs, notes };
  else if (z.alt) two(z.alt.text, z.text);
  else z.items.filter(it => !it.weak || z.changed).slice(0, 3).forEach(it => {
    if (it.kind === "voyelle") two(syl(it.letter, it.to), syl(it.letter, it.from));
    else if (it.kind === "lettre") { if (it.missing && it.start) two(null, z.text); else two(it.heard || "—", it.expected); }
    else if (it.kind === "ajout") two(it.heard, "—");
    else if (it.kind === "change") two(it.word || it.heard, it.word ? z.text : it.expected);
    else if (it.kind === "chadda") two(it.heard, it.expected);
    else if (it.kind === "allonge") two(stretch(it.expected, 5), it.expected);
    else if (it.kind === "idgham") two(it.heard + " " + it.expected, it.expected);
    else if (it.kind === "oubli") two(null, it.expected || z.text);
    else if (["lam", "wasl", "ikhfa", "iqlab", "izhar", "hamza"].includes(it.kind)) two(null, z.text);
  });
  if (z.alt) {
    const md = morphDiff(z.alt.m, z.alt.m0);
    if (md.length) notes.push("Ce que ça change : " + md.join(" ; ") + ".");
    notes.push(`Le mot que tu as dit est dans ${surName(z.alt.s)}, verset ${z.alt.a}.`);
  }
  const src = it0.kind === "glisse" ? it0.to : it0.src;
  if (src && src.s && src.a) notes.push(src.s === S.id ? `Verset qui ressemble : verset ${src.a} de cette sourate (touche son numéro pour le relire).` : `Verset qui ressemble : ${surName(src.s)}, verset ${src.a}.`);
  if (z.items.some(i => i.ref)) notes.push(`Comparé à ${recInfo(settings().rec).short} : chez lui, cette lettre s'entend nettement ; chez toi, c'est autre chose qu'on entend.`);
  return { pairs: pairs.filter(([a, b]) => a || b), notes };
}

/* ---------- apprendre ma voix : la reconnaissance s'adapte à ta voix et à ton micro ---------- */
// Tu récites ~10 min de versets choisis (toutes les lettres, voyelles, chadda, madd). Tout reste sur l'appareil.
const VX = { list: null, voice: null, cal: [], i: 0, cap: null, on: false, wait: false, say: "", sayCls: "", lvl: 0, sp: false, bad: null, train: null, res: null };
const VX_GOAL = 10; // minutes conseillées
function vxSend(m, tr) { if (!AS.w) return false; AS.w.postMessage(m, tr || []); return true; }
function vxMin() { return (VX.list || []).filter(v => v.ok).reduce((t, v) => t + v.dur, 0) / 60; }
const pct = x => (x * 100).toFixed(1).replace(".", ",") + " %";
function vxCard() {
  const box = $("voixCard"); if (!box) return;
  box.textContent = "";
  const t = el("div");
  t.appendChild(el("b", null, "Apprendre ma voix"));
  const v = VX.voice, min = vxMin();
  let sub = "Rihal apprend comment ta voix et ton micro sonnent, pour mieux te reconnaître (≈ 10 min, en plusieurs fois si tu veux).";
  if (!asrReady()) sub = "Active d'abord la reconnaissance automatique (juste au-dessus), puis reviens ici.";
  else if (v && v.date) sub = v.on ? `Reconnaissance adaptée à ta voix · erreurs ${pct(v.base)} → ${pct(v.after)} sur tes versets de contrôle` : `Apprentissage fait, mais il n'aidait pas assez sur tes versets de contrôle : désactivé.`;
  else if (VX.list && VX.list.length) sub = `${min.toFixed(1).replace(".", ",")} min enregistrées sur ${VX_GOAL}.`;
  t.appendChild(el("span", null, sub));
  box.appendChild(t);
  const b = el("button", "btn primary", v && v.date ? "Compléter" : VX.list && VX.list.length ? "Continuer" : "Commencer");
  b.disabled = !asrReady();
  b.onclick = () => { location.hash = "voix"; };
  box.appendChild(b);
  box.classList.toggle("done", !!(v && v.on));
  if (asrReady() && VX.list === null) vxSend({ t: "calList" });
}
function vxOnReco(m) {
  switch (m.t) {
    case "calList": VX.list = m.verses; VX.voice = m.voice; VX.cal = m.cal; vxCard(); if (!$("voix").hidden) renderVoix(); break;
    case "calLvl": VX.lvl = m.db; VX.sp = m.sp; vxLevel(); break;
    case "calAuto": if (VX.on && !VX.wait) vxNext(); break;
    case "calMore": if (VX.on && !VX.wait) { VX.say = "Continue le verset jusqu'au bout."; VX.sayCls = ""; const e = $("vxSay"); if (e) { e.textContent = VX.say; e.className = "vx-say"; } } break;
    case "calVerse": vxVerseDone(m); break;
    case "calProgress": VX.train = m; renderVoix(); break;
    case "calDone": VX.train = null; VX.res = m; vxSend({ t: "calList" }); renderVoix(); break;
    case "calZip": { const a = document.createElement("a"); a.href = URL.createObjectURL(m.zip); a.download = "rihal-ma-voix.zip"; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000); break; }
    case "calError": VX.say = "Problème : " + m.msg; VX.sayCls = "bad"; renderVoix(); break;
  }
}
function vxTodo() { const done = new Set((VX.list || []).filter(v => v.ok).map(v => v.key)); return VX.cal.findIndex(c => !done.has(c.key)); }
function renderVoix() {
  const v = $("voix"); if (v.hidden) return;
  v.textContent = "";
  const bar = el("header", "bar");
  const back = el("button", "back-btn"); back.setAttribute("aria-label", "Réglages"); back.innerHTML = '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M15.4 5.4 14 4l-8 8 8 8 1.4-1.4L8.8 12z"/></svg><span>Réglages</span>'; back.onclick = () => { location.hash = "reglages"; };
  bar.appendChild(back); const tt = el("div", "bar-title"); tt.appendChild(el("span", "h-title", "Apprendre ma voix")); bar.appendChild(tt); bar.appendChild(el("span"));
  v.appendChild(bar);
  if (!asrReady()) { v.appendChild(el("p", "vx-intro", "La reconnaissance automatique n'est pas encore chargée. Reviens à l'accueil et charge-la d'abord.")); return; }
  if (!VX.list) { v.appendChild(el("p", "vx-intro", "Chargement…")); vxSend({ t: "calList" }); return; }
  v.appendChild(el("p", "vx-intro", "Récite chaque verset affiché, normalement, comme tu récites d'habitude. Quand tu t'arrêtes, Rihal passe tout seul au suivant. Tu peux faire une pause et revenir plus tard : rien n'est perdu. Tes enregistrements restent sur ta tablette."));
  const min = vxMin(), n = VX.list.filter(x => x.ok).length;
  const pg = el("div", "vx-prog"), fill = el("i"); fill.style.width = Math.min(100, min / VX_GOAL * 100) + "%"; pg.appendChild(fill); v.appendChild(pg);
  const meta = el("div", "vx-meta"); meta.appendChild(el("span", null, `${min.toFixed(1).replace(".", ",")} min sur ${VX_GOAL}`)); meta.appendChild(el("span", null, `${n} / ${VX.cal.length} versets`)); v.appendChild(meta);
  if (VX.i < 0 || VX.i >= VX.cal.length || (!VX.on && VX.list.some(x => x.ok && x.key === (VX.cal[VX.i] || {}).key))) VX.i = Math.max(0, vxTodo());
  const c = VX.cal[VX.i];
  if (c && vxTodo() >= 0 || VX.on) {
    const card = el("div", "vx-verse" + (VX.on ? " rec" : ""));
    const [s, a] = c.key.split(":").map(Number);
    card.appendChild(el("div", "vx-ref", `${surName(s)} · verset ${a}`));
    const ar = el("div", "vx-ar"); c.w.forEach((w, k) => { const sp = el("span", VX.bad && VX.bad.key === c.key && VX.bad.w.has(k) ? "bad" : null, w); ar.appendChild(sp); ar.appendChild(document.createTextNode(" ")); }); card.appendChild(ar);
    const lv = el("div", "vx-lvl"); lv.id = "vxLvl"; lv.appendChild(el("i")); card.appendChild(lv);
    const say = el("div", "vx-say " + VX.sayCls, VX.say); say.id = "vxSay"; card.appendChild(say);
    v.appendChild(card);
    const row = el("div", "vx-row");
    const mic = el("button", "btn primary", VX.on ? "Pause" : n ? "Continuer" : "Commencer");
    mic.onclick = () => VX.on ? vxPause() : vxStart();
    row.appendChild(mic);
    const skip = el("button", "btn", "Passer ce verset"); skip.onclick = () => vxSkip(); row.appendChild(skip);
    v.appendChild(row);
  } else v.appendChild(el("p", "vx-res", "Tous les versets de l'étalonnage sont enregistrés ✓"));
  // apprentissage
  if (VX.train) {
    const r = el("div", "vx-res"); r.appendChild(el("b", null, "Rihal apprend ta voix…")); r.appendChild(el("p", null, `étape ${VX.train.step} sur ${VX.train.of} · environ une minute`));
    const p2 = el("div", "vx-prog"), f2 = el("i"); f2.style.width = (VX.train.step / VX.train.of * 100) + "%"; p2.appendChild(f2); r.appendChild(p2); v.appendChild(r);
  } else {
    const can = min >= 2.5 && n >= 8;
    const res = VX.res || (VX.voice && VX.voice.date ? { ok: true, on: VX.voice.on, base: VX.voice.base, after: VX.voice.after, n: VX.voice.n, min: VX.voice.min } : null);
    if (res && res.ok) {
      const r = el("div", "vx-res");
      r.appendChild(el("b", null, res.on ? "Ta voix est apprise ✓" : "Pas d'amélioration mesurable"));
      r.appendChild(el("p", null, `Sur tes versets de contrôle (jamais vus pendant l'apprentissage), les erreurs de reconnaissance passent de ${pct(res.base)} à ${pct(res.after)}.` + (res.on ? " La correction personnelle est activée pour toute la récitation." : " On garde donc la reconnaissance d'origine. Enregistre plus de versets, puis relance.")));
      r.appendChild(el("p", null, `Appris sur ${res.n} versets (${res.min.toFixed(1).replace(".", ",")} min). La durée des madd et des ghunna n'est jamais adaptée : un madd trop court reste signalé.`));
      if (VX.voice && VX.voice.date) { const tg = el("label", "check"); const cb = el("input"); cb.type = "checkbox"; cb.checked = !!VX.voice.on; cb.onchange = () => vxSend({ t: "calToggle", on: cb.checked }); tg.appendChild(cb); tg.appendChild(el("span", null, " Utiliser ma voix apprise")); r.appendChild(tg); }
      v.appendChild(r);
    } else if (res && !res.ok) v.appendChild(el("p", "vx-res", `Il faut au moins 2,5 minutes de versets réussis pour apprendre (tu en as ${min.toFixed(1).replace(".", ",")}).`));
    const go = el("button", "btn" + (can ? " primary" : ""), VX.voice && VX.voice.date ? "Réapprendre avec tous mes versets" : "Apprendre ma voix maintenant");
    go.disabled = !can || VX.on;
    go.onclick = () => { VX.res = null; VX.train = { step: 0, of: 8 }; vxSend({ t: "calTrain" }); renderVoix(); };
    const w = el("div", "vx-row"); w.appendChild(go); v.appendChild(w);
    if (!can) v.appendChild(el("p", "vx-meta", "Possible dès 2,5 minutes ; le mieux est d'aller jusqu'à 10."));
  }
  // versets à refaire
  const redo = VX.list.filter(x => !x.ok);
  const lst = el("div", "vx-list");
  if (redo.length) lst.appendChild(el("p", null, `${redo.length} verset${redo.length > 1 ? "s" : ""} mis de côté (bruit ou lecture différente du texte) : ${redo.map(x => x.key).join(", ")}. Ils ne servent pas à l'apprentissage.`));
  v.appendChild(lst);
  const sm = el("div", "vx-small");
  const ex = el("button", "btn", "Exporter mes enregistrements (.zip)"); ex.disabled = !VX.list.length; ex.onclick = () => vxSend({ t: "calExport" }); sm.appendChild(ex);
  const cl = el("button", "btn", "Tout effacer"); cl.disabled = !VX.list.length && !VX.voice; cl.onclick = () => { if (confirm("Effacer tous tes enregistrements d'étalonnage et la voix apprise ?")) { VX.res = null; vxSend({ t: "calClear" }); } }; sm.appendChild(cl);
  v.appendChild(sm);
  v.appendChild(el("p", "vx-meta", "L'export sert si tu veux garder tes enregistrements, ou les partager pour améliorer Rihal : un fichier .wav par verset et un petit rapport."));
}
function vxLevel() {
  const lv = $("vxLvl"); if (!lv) return;
  const x = Math.max(0, Math.min(1, (VX.lvl + 60) / 50));
  lv.firstChild.style.width = (x * 100).toFixed(0) + "%"; lv.classList.toggle("sp", !!VX.sp);
}
async function vxStart() {
  if (VX.on || !asrReady()) return;
  const cap = await openMic(t => { VX.say = t; VX.sayCls = "bad"; renderVoix(); });
  if (!cap) return;
  VX.cap = cap; VX.on = true; VX.bad = null;
  if (cap.port) vxSend({ t: "calMic", port: cap.port, rate: cap.rate }, [cap.port]);
  else { vxSend({ t: "calMic", port: { set onmessage(_) {} }, rate: cap.rate }); cap.node.onaudioprocess = ev => { const d = new Float32Array(ev.inputBuffer.getChannelData(0)); AS.w && AS.w.postMessage({ t: "calAudio", data: d }, [d.buffer]); }; }
  VX.i = Math.max(0, VX.i);
  vxBegin();
}
function vxBegin() {
  const c = VX.cal[VX.i]; if (!c) { vxPause(); return; }
  VX.wait = false; VX.say = "Récite ce verset."; VX.sayCls = "";
  vxSend({ t: "calStart", key: c.key });
  renderVoix();
}
function vxNext() { // fin du verset (silence) : on l'envoie à l'analyse, et on enchaîne
  if (!VX.on) return;
  VX.wait = true; vxSend({ t: "calStop" });
}
function vxVerseDone(m) {
  const c = VX.cal[VX.i];
  if (m.empty) { VX.say = "Je n'ai rien entendu. Récite le verset affiché."; VX.sayCls = "bad"; if (VX.on) { vxSend({ t: "calStart", key: c.key }); VX.wait = false; } renderVoix(); return; }
  if (!VX.list.some(x => x.key === m.key)) VX.list.push({ key: m.key, dur: m.dur, ok: m.ok, per: m.per });
  else VX.list = VX.list.map(x => x.key === m.key ? { key: m.key, dur: m.dur, ok: m.ok, per: m.per } : x);
  if (m.ok) {
    VX.say = "✓ Verset enregistré."; VX.sayCls = "ok"; VX.bad = null;
    const nx = vxTodo(); VX.i = nx < 0 ? VX.cal.length : nx;
  } else {
    const w = (m.words || []).filter(z => z.items.some(i => !i.weak)); VX.bad = { key: m.key, w: new Set(w.map(z => z.w)) };
    const it = w.length && w[0].items.find(i => !i.weak);
    VX.say = it ? `On recommence ce verset : sur « ${w[0].text} », ${issueText(it)}` : "On recommence ce verset : le son n'était pas assez clair (bruit, ou un autre passage ?).";
    VX.sayCls = "bad";
  }
  vxCard();
  if (VX.on && VX.i < VX.cal.length) { vxSend({ t: "calStart", key: VX.cal[VX.i].key }); VX.wait = false; renderVoix(); }
  else { vxPause(); }
}
function vxSkip() {
  const k = VX.cal[VX.i] && VX.cal[VX.i].key;
  VX.i = (VX.i + 1) % VX.cal.length;
  let g = 0; while (VX.list.some(x => x.ok && x.key === VX.cal[VX.i].key) && g++ < VX.cal.length) VX.i = (VX.i + 1) % VX.cal.length;
  VX.bad = null; VX.say = ""; VX.sayCls = "";
  if (VX.on) { vxSend({ t: "calCancel" }); vxBegin(); } else renderVoix();
}
function vxPause() {
  if (VX.cap) { closeMic(VX.cap); VX.cap = null; }
  if (VX.on) vxSend({ t: "calCancel" });
  VX.on = false; VX.wait = false; renderVoix();
}
// une erreur précise, en mots simples
const VOWEL_FR = { "َ": "a (fatha)", "ُ": "ou (damma)", "ِ": "i (kasra)", "": "sans voyelle (soukoun)" };
function issueText(it) {
  if (it.kind === "voyelle") return `sur la lettre ${it.letter}, j'ai entendu « ${VOWEL_FR[it.to] || it.to} » au lieu de « ${VOWEL_FR[it.from] || it.from} ».`;
  if (it.kind === "lettre") return `j'ai entendu « ${it.heard} » au lieu de « ${it.expected} ».`;
  if (it.kind === "oubli") return `il manque « ${it.expected} ».`;
  if (it.kind === "ajout") return `j'ai entendu « ${it.heard} » en trop.`;
  return "";
}

window.__vx = { VX, AS, pause: () => vxPause(), diag: () => asrDiag, reco: m => onReco(m), work: m => worker.onmessage({ data: m }), lv: { get H() { return H; }, setRes: (vi, r) => { results[vi] = r; }, diag: (vi, d) => { asrDiag[vi] = d; }, evaluate: () => lvEvaluate(), goto: vi => lvGoto(vi) }, bad: () => results.map(r => r && r.items.filter(isBad).map(i => i.w + ":" + (i.asr ? "asr-" + (i.asr.alt ? "mot" : i.asr.items[0].kind) : i.kind))) }; // (tests automatiques)
// ce dont ont besoin ia.js (mot à mot en français) et arabe.js (onglet Arabe)
window.RihalUI = { $, el, elr, store, arGet, arSet, AR_ACTS, dbGet, dbPut, loadFr, frText, disp, get S() { return S; } };
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
// demander au navigateur de ne pas effacer les données de Rihal (progression, comptes) quand l'appareil manque de place
try { if (navigator.storage && navigator.storage.persist) navigator.storage.persisted().then(p => { if (!p) navigator.storage.persist(); }).catch(() => {}); } catch (_) {}
})();
