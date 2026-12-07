/* Rihal — IA (Gemini, clé gratuite partagée avec « Parler arabe ») :
   - mot à mot du Coran en français (quran.com ne le donne qu'en anglais) : traduit une fois, gardé sur l'appareil ;
   - fiches et mots des tomes 2 et 3 de Médine (arabe.js). */
const IA = (() => {
  const API = "https://generativelanguage.googleapis.com/v1beta", LS = "rihal_parler_arabe_v1";
  const st = () => { try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (_) { return {}; } };
  const key = () => (st().key || "").trim();
  let models = null; const noThink = new Set();
  async function list(k) {
    if (models) return models;
    const s = st();
    if (s.model && s.model !== "auto") return (models = [s.model]);
    let names = [];
    try {
      const r = await fetch(API + "/models?pageSize=1000", { headers: { "x-goog-api-key": k } });
      if (r.status === 400 || r.status === 401 || r.status === 403) throw Object.assign(new Error("clé Gemini refusée"), { fatal: true });
      if (r.ok) names = ((await r.json()).models || []).filter(m => (m.supportedGenerationMethods || []).includes("generateContent")).map(m => m.name.replace(/^models\//, ""));
    } catch (e) { if (e.fatal) throw e; }
    const bad = /(image|tts|audio|live|embed|vision|thinking|exp|learnlm|robotics|computer|native|8b)/i;
    const ver = n => parseFloat((n.match(/^gemini-(\d+(?:\.\d+)?)/) || [0, 0])[1]);
    const flash = names.filter(n => /^gemini-\d+(\.\d+)?-flash/.test(n) && !bad.test(n));
    const score = n => ver(n) * 10 - (/lite/.test(n) ? 100 : 0) - (/preview/.test(n) ? 1 : 0);
    flash.sort((a, b) => score(b) - score(a));
    models = flash.length ? flash : ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash"];
    if (s.lastModel && models.includes(s.lastModel)) models = [s.lastModel, ...models.filter(m => m !== s.lastModel)];
    return models;
  }
  const thinking = m => /^gemini-2\.5-flash/.test(m) ? { thinkingBudget: 0 } : /^gemini-[3-9]/.test(m) ? { thinkingLevel: "low" } : null;
  // réponse JSON (schéma imposé) ; essaie les modèles un par un (quota épuisé, modèle absent…)
  async function json(prompt, schema, { temp = 0.2, timeout = 60000 } = {}) {
    const k = key(); if (!k) throw Object.assign(new Error("pas de clé Gemini"), { nokey: true });
    let last = new Error("aucun modèle disponible");
    for (const m of await list(k)) {
      const body = { contents: [{ role: "user", parts: [{ text: prompt }] }], generationConfig: { temperature: temp, responseMimeType: "application/json", responseSchema: schema } };
      const th = !noThink.has(m) && thinking(m); if (th) body.generationConfig.thinkingConfig = th;
      const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), timeout);
      try {
        let r = await fetch(`${API}/models/${m}:generateContent`, { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": k }, body: JSON.stringify(body), signal: ctl.signal });
        if (r.status === 400 && th) { noThink.add(m); delete body.generationConfig.thinkingConfig; r = await fetch(`${API}/models/${m}:generateContent`, { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": k }, body: JSON.stringify(body), signal: ctl.signal }); }
        if (r.status === 401 || r.status === 403) throw Object.assign(new Error("clé Gemini refusée"), { fatal: true });
        if (!r.ok) { last = new Error(r.status === 429 ? "quota gratuit du jour épuisé" : "erreur " + r.status); continue; }
        const j = await r.json();
        const txt = ((j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || []).filter(p => !p.thought).map(p => p.text || "").join("").trim();
        const t = txt.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
        try { const o = JSON.parse(t); try { const s = st(); s.lastModel = m; localStorage.setItem(LS, JSON.stringify(s)); } catch (_) {} return o; } catch (_) { last = new Error("réponse illisible"); continue; }
      } catch (e) {
        if (e.fatal) throw e;
        last = e.name === "AbortError" ? new Error("le modèle ne répond pas") : new Error("pas de connexion internet ?");
      } finally { clearTimeout(tm); }
    }
    throw last;
  }
  return { key, has: () => !!key(), json };
})();

/* ---------- mot à mot du Coran en français ---------- */
const WFR = new Map(); // "s:a" -> [traductions] (ou une promesse)
const WFR_SCHEMA = { type: "OBJECT", properties: { v: { type: "ARRAY", items: { type: "OBJECT", properties: { n: { type: "INTEGER" }, w: { type: "ARRAY", items: { type: "OBJECT", properties: { i: { type: "INTEGER" }, fr: { type: "STRING" } }, required: ["i", "fr"] } } }, required: ["n", "w"] } } }, required: ["v"] };
// analyse grammaticale de chaque mot (Quranic Arabic Corpus, déjà utilisée par la reconnaissance) : lemme, préfixes, suffixes
let MORPHO = null;
const morpho = () => MORPHO || (MORPHO = fetch("data/morpho.json?v=20").then(r => r.ok ? r.json() : null).catch(() => null));
const POS = { N: "nom", V: "verbe", P: "particule" };
function morphTxt(m) {
  if (!m) return "";
  const [root, lem, pos, feat, pre, suf] = m.split("|"), f = feat || "", bits = [];
  if (lem) bits.push(`lemme ${lem}`);
  bits.push(/PRON/.test(f) ? "pronom" : POS[pos] || pos);
  if (/IMPF/.test(f)) bits.push("inaccompli"); else if (/PERF/.test(f)) bits.push("accompli"); else if (/IMPV/.test(f)) bits.push("impératif");
  if (/PASS/.test(f)) bits.push("passif");
  if (/ACT_PCPL/.test(f)) bits.push("participe actif"); else if (/PASS_PCPL/.test(f)) bits.push("participe passif");
  const per = (f.match(/\b([123])(MS|FS|MD|FD|MP|FP|M|F|D|P|S)\b/) || [])[0]; if (per) bits.push(per);
  const parts = x => (x || "").split(/[+,]/).filter(Boolean);
  if (parts(pre).length) bits.push(`collé devant : ${parts(pre).join(" + ")}`);
  if (parts(suf).length) bits.push(`collé derrière : ${parts(suf).join(" + ")}`);
  if (root) bits.push(`racine ${root}`);
  return bits.join(", ");
}
// traduction française mot à mot du verset vi de la sourate ouverte (et de quelques suivants, en une seule demande)
async function wbwFr(vi) {
  const { S, dbGet, dbPut, loadFr, frText, disp } = window.RihalUI;
  if (!S || !S.v[vi]) return null;
  const V = S.v[vi], s = +V.k.slice(0, 3), k = s + ":" + V.n;
  if (WFR.has(k)) return WFR.get(k);
  const hit = await dbGet("wfr2:" + k);
  if (hit && hit.length === V.w.length) { WFR.set(k, hit); return hit; }
  if (!IA.has()) return null;
  // ce verset, puis les suivants pas encore traduits (≈ 70 mots par demande)
  const batch = []; let words = 0;
  for (let j = vi; j < S.v.length && words < 70; j++) {
    const W = S.v[j]; if (+W.k.slice(0, 3) !== s) break;
    const kk = s + ":" + W.n; if (j > vi && (WFR.has(kk) || await dbGet("wfr2:" + kk))) break;
    batch.push(j); words += W.w.length;
  }
  const p = (async () => {
    const [fr, mo] = await Promise.all([loadFr(s).catch(() => null), morpho()]);
    const lines = batch.map(j => {
      const W = S.v[j], t = fr && fr.find(x => x.n === W.n), M = mo && mo[s - 1] && mo[s - 1][W.n - 1];
      const ws = W.w.map((x, i) => `  ${i + 1}. ${disp(x[0])}${x[3] ? ` — anglais : « ${x[3]} »` : ""}${M && M[i] ? ` — ${morphTxt(M[i])}` : ""}`).join("\n");
      return `Verset ${s}:${W.n} (${W.w.length} mots)\nsens du verset (Rachid Maach) : « ${t ? frText(t.t) : "?"} »\n${ws}`;
    }).join("\n\n");
    const prompt = `Tu fais le mot à mot du Coran en français, pour un francophone qui apprend l'arabe et veut savoir exactement ce que veut dire CHAQUE mot arabe.
Règle principale : sous chaque mot arabe, mets ce que CE mot-là veut dire, pas le morceau de la phrase française qui tombe à la même place. L'ordre des mots arabes n'est pas celui du français (verbe avant le sujet, complément avant le verbe, adjectif après le nom…) : ne décale jamais un sens vers le mot voisin.
- Traduis chaque mot seul, en 1 à 5 mots, au sens qu'il a dans ce verset. Le sens du verset sert seulement à choisir le bon sens du mot.
- Ce qui est collé au mot fait partie de sa traduction : وَ « et », فَ « alors », بِ « par, avec », لِ « pour, à », كَ « comme », الـ « le, la », سَـ « va… », et les pronoms collés (ـهُ « le, lui, son », ـهُمْ « eux, leur », ـكَ « toi, ton », ـنَا « nous, notre »…). Exemple : بِسْمِ = « au nom », لِلَّهِ = « à Allah », نَعْبُدُ = « nous adorons », إِيَّاكَ = « toi (seul) ».
- Verbe : garde la personne (« ils ont cru », « nous adorons », « crains »). Pas de mot ajouté qui n'est dans aucun mot arabe.
- L'analyse grammaticale et la glose anglaise donnent le sens exact de chaque mot : appuie-toi dessus.
- Exactement une entrée par mot, avec son numéro i. Pas de commentaire.
Réponds en JSON : {"v": [{"n": numéro du verset, "w": [{"i": 1, "fr": "…"}, …]}]}.

${lines}`;
    try {
      const r = await IA.json(prompt, WFR_SCHEMA, { temp: 0.1 });
      for (const j of batch) {
        const W = S.v[j], got = (r.v || []).find(x => +x.n === W.n);
        if (!got || !Array.isArray(got.w)) continue;
        const out = W.w.map((_, i) => { const e = got.w.find(z => +z.i === i + 1); return e && typeof e.fr === "string" ? e.fr.trim() : null; });
        if (out.every(Boolean)) { const kk = s + ":" + W.n; WFR.set(kk, out); dbPut("wfr2:" + kk, out); }
      }
    } catch (e) { WFR.delete(k); throw e; }
    return WFR.get(k) || null;
  })();
  WFR.set(k, p);
  batch.slice(1).forEach(j => WFR.set(s + ":" + S.v[j].n, p.then(() => { const x = WFR.get(s + ":" + S.v[j].n); return x && !x.then ? x : null; })));
  return p.catch(err => { batch.forEach(j => { const kk = s + ":" + S.v[j].n; if (WFR.get(kk) && WFR.get(kk).then) WFR.delete(kk); }); throw err; });
}
