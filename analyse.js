// Rihal — analyse d'un verset récité, à partir de ce que le modèle a entendu (probabilités trame par trame).
// Ce qui est repéré (toujours avec des preuves nettes : dans le doute, on ne dit rien) :
//  - mémorisation : mot oublié, ajouté ou changé ; début ou fin du verset oubliés ou changés (souvent la fin d'un verset
//    qui ressemble : « غَفُورٌ رَّحِيمٌ » au lieu de « عَلِيمٌ حَكِيمٌ ») ; passage d'un verset qui ressemble (mutashâbihât),
//    avec le verset d'où il vient ; petits mots de liaison (وَ، فَ…) ;
//  - prononciation : voyelles, lettres qui se ressemblent, lettres de la gorge avalées, hamza, tanwin, chadda ;
//  - tajwid : madd et ghunna (durées, duree.js), idghâm, ikhfâ', iqlâb, izhâr, lâm solaire, hamzat al-wasl, qalqala ;
//  - arrêts : coupure au milieu d'un mot, et pour chaque passage d'un mot à l'autre la durée du silence (l'écran décide
//    avec les signes d'arrêt du mushaf : ۘ arrêt obligatoire, ۙ arrêt interdit, et la nature des mots).
// Fonctionne dans le fil de la reconnaissance (reco.js) et dans les tests (Node).
import { TOKENS, BLANK_ID } from "./tilawa/recitation/tokens.js";
import * as VX from "./voix.js?v=20";
import * as DUR from "./duree.js?v=20";
import { SIMILAR_VERSE_RULE, similarVerseEligible, similarVersePick } from "./tilawa/recitation/structural.js";

// écriture phonétique du modèle -> texte lisible (lettres doublées = chadda, voyelles longues simplifiées)
export function phonText(ph) {
  return (ph || "").replace(/ۦ+/g, "ي").replace(/ۥ+/g, "و").replace(/ا{2,}/g, "ا").replace(/ں+/g, "ن").replace(/۾+/g, "م").replace(/[ڇؙۜ]/g, "")
    .replace(/([بتثجحخدذرزسشصضطظعغفقكلمنهوي])\1+/g, "$1ّ");
}
// forme « sans durées » : pour comparer deux prononciations sans tenir compte de la longueur des madds
export const collapse = ph => (ph || "").replace(/[ڇؙۜ]/g, "").replace(/(.)\1+/g, "$1");

// genres d'écarts qui viennent de la mémoire (mot, début, fin, passage) et non de la prononciation
export const MEMO_KINDS = ["oubli", "change", "ajout", "ordre", "debut-oublie", "fin", "fin-oubliee", "mutashabih", "glisse", "verset-saute"];

// arrêter puis reprendre au mot suivant est maladroit juste après un mot qui annonce une suite :
// préposition, particule (لا، إِنَّ، لَوْ، ثُمَّ، قَدْ…), pronom relatif (ٱلَّذِينَ، مَنْ, مَا)
export function boundWord(m) {
  if (!m) return false;
  const f = m.split("|"), nat = f[2], tr = (f[3] || "").split(","), suf = f[5] || "";
  if (nat === "P") return !suf || tr.includes("ACC");
  if (nat === "N") return tr.includes("REL") && !suf;
  return false;
}

// Au début d'un verset, le modèle entend parfois la 1re lettre doublée (« ككَ » pour « كَ ») : la dernière lettre du
// verset d'avant était la même (« رَكَّبَكْ » puis « كَلَّا »). Une lettre doublée est impossible en tout début de
// verset : on la compte comme la lettre simple.
const TID0 = new Map(); TOKENS.forEach((t, i) => TID0.set(t, i));
function startGeminate(lp, T, ids) {
  if (!ids.length) return lp;
  const e = TOKENS[ids[0]], b = e.replace(/[َُِ]+$/, ""), v = e.slice(b.length);
  if (b.length !== 1) return lp;
  const gid = TID0.get(b + b + v); if (gid == null) return lp;
  const NV = TOKENS.length; let out = null;
  for (let t = 0, seen = 0; t < T && seen < 2; t++) {
    let bi = 0, bv = -Infinity; for (let k = 0; k < NV; k++) if (lp[t * NV + k] > bv) { bv = lp[t * NV + k]; bi = k; }
    if (bi === BLANK_ID || bv < Math.log(0.3)) continue;
    seen++;
    if (bi === gid) { if (!out) out = lp.slice(); const x = out[t * NV + gid]; out[t * NV + gid] = out[t * NV + ids[0]]; out[t * NV + ids[0]] = x; }
  }
  return out || lp;
}
export function createAnalyzer(raw, opts = {}) {
  const verseWords = (s, a) => raw.surahs[s - 1].ayahs[a - 1].w;
  const getRules = opts.rules || (() => null);
  const getMorpho = opts.morpho || (async () => null);
  const morphOf = (M, s, a, w) => { try { const x = M[s - 1][a - 1]; return x ? x[w] : null; } catch (_) { return null; } };

  // tous les mots du Coran (forme prononcée) -> première occurrence
  let LEX = null, LEXC = null;
  function lexicon() {
    if (LEX) return LEX;
    LEX = new Map();
    raw.surahs.forEach(S => S.ayahs.forEach(A => A.w.forEach((w, i) => { if (!LEX.has(w[1])) LEX.set(w[1], [S.n, A.n, i]); })));
    return LEX;
  }
  function lexNear(ph, exact) { // mot du Coran le plus proche de ce qui a été entendu (durées ignorées)
    if (!ph) return null;
    if (!LEXC) { LEXC = new Map(); for (const [k, v] of lexicon()) { const c = collapse(k); if (!LEXC.has(c)) LEXC.set(c, v); } }
    const c = collapse(ph); let hit = LEXC.get(c);
    if (!hit && !exact && c.length >= 4) { let bd = 2; for (const [k, v] of LEXC) { if (Math.abs(k.length - c.length) > 1) continue; const e = VX.editDistance(k, c); if (e < bd) { bd = e; hit = v; } } }
    return hit ? verseWords(hit[0], hit[1])[hit[2]][2] : null;
  }
  // débuts et fins de versets (1 à 4 mots), pour dire d'où vient ce qui a été dit à la place
  let OPENS = null, ENDS = null;
  function phrases() {
    if (OPENS) return;
    OPENS = new Map(); ENDS = new Map();
    const add = (M, k, v) => { if (!k) return; const l = M.get(k); if (l) { if (l.length < 40) l.push(v); } else M.set(k, [v]); };
    raw.surahs.forEach(S => S.ayahs.forEach(A => {
      const W = A.w, n = W.length;
      for (let k = 1; k <= Math.min(4, n); k++) {
        add(OPENS, collapse(W.slice(0, k).map(x => x[1]).join("")), [S.n, A.n, 0, k]);
        add(ENDS, collapse(W.slice(n - k).map(x => x[1]).join("")), [S.n, A.n, n - k, k]);
      }
    }));
  }
  // cands : phonèmes candidats (du plus long au plus court) ; renvoie le verset (le plus proche de s:a) d'où ils viennent
  function findPhrase(cands, end, s, a) {
    phrases();
    const M = end ? ENDS : OPENS;
    const pick = list => {
      const l = list.filter(([x, y]) => !(x === s && y === a));
      if (!l.length) return null;
      l.sort((p, q) => (p[0] !== s) - (q[0] !== s) || Math.abs(p[1] - a) - Math.abs(q[1] - a));
      const [x, y, w0, k] = l[0], W = verseWords(x, y);
      return { s: x, a: y, w: w0, n: k, text: W.slice(w0, w0 + k).map(z => z[2]).join(" ") };
    };
    for (const c of cands) { const l = M.get(collapse(c)); if (l) { const r = pick(l); if (r) return r; } }
    const c = collapse(cands[0] || ""); if (c.length < 6) return null;
    const tol = Math.max(1, Math.floor(c.length * 0.12));
    let best = null, bd = tol + 1;
    for (const [k, l] of M) {
      if (Math.abs(k.length - c.length) > tol) continue;
      const e = VX.editDistance(k, c);
      if (e < bd) { const r = pick(l); if (r) { bd = e; best = r; } }
    }
    return best;
  }
  // mot changé : ce qu'il a dit (en clair si c'est un mot du Coran), et le mot entier qu'il a dit à la place si on le retrouve
  function changeItem(x, W) {
    const w = W[x.w], ph = w ? w[1] : "", pairs = x.pairs || [[x.heard, x.expected]];
    let word = null, alt = ph, at = 0, ok = !!ph;
    for (const [h, e] of pairs) { const i = alt.indexOf(e, at); if (i < 0) { ok = false; break; } alt = alt.slice(0, i) + h + alt.slice(i + e.length); at = i + h.length; }
    if (ok) { const t = lexNear(alt); if (t && collapse(alt) !== collapse(ph) && t !== w[2]) word = t; }
    const start = x.w === 0 && ph.startsWith(pairs[0][1]);
    const heard = pairs.map(([h]) => lexNear(h, true) || phonText(h)).join(" … ");
    return { kind: "change", heard, expected: pairs.map(([, e]) => phonText(e)).join(" … "), word, start };
  }

  // verset qui ressemble (mutashâbih) : une partie du verset a-t-elle été remplacée par la partie correspondante d'un verset
  // qui lui ressemble (ou des mots sautés comme dans ce verset) ? Règle « verset similaire » de Tilawa, verset connu.
  function similar(s, a, lp, T) {
    const R = getRules(); if (!R) return null;
    const g = VX.greedy(lp, T);
    if (g.ids.length < 8) return null;
    const tokens = g.ids.map((id, i) => ({ sym: TOKENS[id], frame: g.frames[i], t: +(g.frames[i] * 0.04).toFixed(2) }));
    const cands = R.similarVerseCandidates(tokens, [[s, a]], true, T * 0.04, c => similarVerseEligible(c));
    return similarVersePick(cands, SIMILAR_VERSE_RULE)[0] || null;
  }

  // I = { s, a, lp, T, energy, rate, needStart, needEnd, extra: [{ w, item }], ref (signature du récitateur), level }
  // level : exigence (1 normal, 2 exigeant, 3 très exigeant)
  async function analyze(I) {
    const { s, a, T } = I;
    let lp = I.lp;
    const W = verseWords(s, a), units = VX.verseUnits(W.map(z => z[1])), aw = W.map(z => z[2]), nw = W.length;
    const ref = I.ref && I.ref.ok && I.ref.n === units.ids.length ? I.ref : null, level = I.level || 2;
    lp = startGeminate(lp, T, units.ids);
    const d = VX.diagnose(lp, T, units);
    // où tombe chaque lettre dans son mot (pour la montrer dans le texte) : la lettre, et combien de fois elle vient avant
    const sb = t => (t || "").replace(/[َُِۜڇ]/g, "")[0] || "";
    const at = k => { if (k == null || k < 0 || k >= units.ids.length) return null; const c = sb(TOKENS[units.ids[k]]); let occ = 0; for (let j = k - 1; j >= 0 && units.word[j] === units.word[k]; j--) if (sb(TOKENS[units.ids[j]]) === c) occ++; return { c, occ }; };
    // alignement du texte sur ce qui a été entendu : mots oubliés ou ajoutés, hamza, idghâm, début et fin, arrêts…
    let al = null, gp = [], bords = [];
    try {
      al = DUR.forceAlign(lp, T, units.ids, undefined, undefined, units.word);
      const all = DUR.gaps(lp, T, units, al, { needStart: !!I.needStart, needEnd: !!I.needEnd, text: aw, energy: I.energy || null, ref, level });
      bords = all.filter(x => x.kind === "bord");
      gp = all.filter(x => x.kind !== "bord" && x.sure);
    } catch (err) { if (I.debug) console.log("ANALYSE écarts", err); }
    // durée des madds et des ghunna, mesurée sur ta voix, à ton rythme (et comparée au récitateur, s'il est prêt)
    let dur = null, tempo = null;
    try {
      const r = DUR.measure(lp, T, units, I.rate || DUR.newRate(), I.energy || null, al, ref, level);
      tempo = r.unit ? r.unit.tempo : null;
      dur = r.unit ? r.items.filter(x => x.kind === "madd" || x.kind === "ghunna").map(x => ({ w: x.w, kind: x.kind, exp: x.exp, got: x.got, raw: x.raw, verdict: x.verdict, sure: x.sure, end: x.end, pause: x.pause, ...(x.ratio != null ? { ratio: x.ratio, refGot: x.refGot } : {}) })) : null;
      // chadda trop brève, voyelle brève allongée : vues seulement en comparant au récitateur
      if (r.unit) for (const x of r.items) {
        if (x.kind !== "chadda" && x.kind !== "allonge") continue;
        const b = x.tok.replace(/[َُِ]+$/, ""), v = x.tok.slice(b.length);
        gp.push(x.kind === "chadda" ? { w: x.w, u: x.k, kind: "chadda", heard: b[0] + v, expected: x.tok, sure: true, refRatio: x.ratio } : { w: x.w, u: x.k, kind: "allonge", expected: x.tok, sure: true, refRatio: x.ratio });
      }
    } catch (err) { if (I.debug) console.log("ANALYSE durées", err); }
    // les « en trop » viennent surtout du verset voisin ou d'une reprise : on ne les signale pas
    const words = d.words.map(z => ({ w: z.w, text: aw[z.w], changed: z.changed, heard: z.heardUnits, items: (z.changed ? z.items : z.items.filter(i => !i.weak)).filter(i => i.kind !== "ajout").map(i => i.u != null && !i.at ? { ...i, at: at(i.u) } : i) })).filter(z => z.items.length);
    // plusieurs mots manquants d'affilée vus seulement par le décodage : saut de passage ou suivi en avance (l'alignement tranche)
    const allOm = z => z.items.every(i => i.kind === "oubli"), om = new Set(words.filter(allOm).map(z => z.w)), drop = new Set();
    for (const w of om) { let a0 = w, b0 = w; while (om.has(a0 - 1)) a0--; while (om.has(b0 + 1)) b0++; if (b0 - a0 + 1 >= 3) for (let k = a0 - 1; k <= b0 + 1; k++) drop.add(k); }
    if (drop.size) for (let i = words.length - 1; i >= 0; i--) if (drop.has(words[i].w)) words.splice(i, 1);
    // verset qui ressemble : la preuve la plus forte (tout le verset est comparé aux deux versions)
    let mut = null;
    try { mut = similar(s, a, lp, T); } catch (err) { if (I.debug) console.log("ANALYSE mutashâbih", err); }
    if (mut && mut.family === "drop") for (let w = mut.word; w < mut.word + mut.span && w < nw; w++) gp.push({ w, kind: "mot-oublie", sure: true });
    else if (mut) {
      const F = verseWords(mut.from[0], mut.from[1]);
      gp.push({ w: Math.min(mut.word, nw - 1), kind: "mutashabih", src: { s: mut.from[0], a: mut.from[1], w: mut.j1, text: mut.j2 > mut.j1 ? F.slice(mut.j1, mut.j2).map(z => z[2]).join(" ") : "" }, expected: aw.slice(mut.word, mut.i2).join(" "), omission: mut.kind === "possible_omission", span: mut.span, sure: true });
    }
    // écarts vus par l'alignement (sûrs) : ils complètent ou remplacent ceux du décodage
    const wordsOf = x => (x.words && x.words.length ? x.words : [x.w]).filter(w => w >= 0 && w < nw);
    const ITEM = {
      "mot-oublie": x => ({ kind: "oubli", expected: aw[x.w] }),
      change: x => changeItem(x, W), debut: x => ({ ...changeItem(x, W), src: findPhrase([2, 1, 0].map(k => x.heard + W.slice(x.words || 1, (x.words || 1) + k).map(z => z[1]).join("")), false, s, a) }),
      "debut-oublie": x => ({ kind: "debut-oublie", expected: wordsOf(x).map(w => aw[w]).join(" "), n: wordsOf(x).length }),
      fin: x => {
        const w0 = wordsOf(x)[0], src = findPhrase([2, 1, 0].map(k => W.slice(Math.max(0, w0 - k), w0).map(z => z[1]).join("") + x.heard), true, s, a);
        return { kind: "fin", heard: src ? src.text : phonText(x.heard), expected: aw.slice(w0).join(" "), src };
      },
      "fin-oubliee": x => ({ kind: "fin-oubliee", expected: aw.slice(wordsOf(x)[0]).join(" "), n: nw - wordsOf(x)[0] }),
      mutashabih: x => ({ kind: "mutashabih", src: x.src, expected: x.expected, omission: x.omission, span: x.span }),
      ordre: x => ({ kind: "ordre", expected: wordsOf(x).map(w => aw[w]).join(" "), before: x.before >= 0 && x.before < nw ? aw[x.before] : "" }),
      chadda: x => ({ kind: "chadda", heard: phonText(x.heard), expected: phonText(x.expected), ...(x.refRatio != null ? { short: x.refRatio } : {}) }),
      lettre: x => ({ kind: "lettre", heard: phonText(x.heard), expected: phonText(x.expected), twin: x.twin !== false }),
      allonge: x => ({ kind: "allonge", expected: phonText(x.expected), letter: sb(x.expected), vowel: (x.expected.match(/[َُِ]$/) || [""])[0], times: x.refRatio }),
      "lettre-oubliee": x => ({ kind: "lettre", heard: "", expected: x.expected, missing: true, ...(x.start ? { start: true } : {}), ...(x.throat ? { throat: true } : {}), ...(x.nun ? { nun: true, tanwin: !!x.tanwin } : {}) }),
      hamza: x => ({ kind: "hamza", expected: x.expected }),
      idgham: x => ({ kind: "idgham", heard: x.heard, expected: x.expected }),
      lam: x => ({ kind: "lam", expected: phonText(x.expected) }),
      wasl: x => ({ kind: "wasl" }),
      ikhfa: x => ({ kind: "ikhfa" }), iqlab: x => ({ kind: "iqlab" }), izhar: x => ({ kind: "izhar" }),
      voyelle: x => ({ kind: "voyelle", heard: x.heard, expected: x.expected, letter: x.letter, from: x.from, to: x.to, ...(x.qalqala ? { qalqala: true } : {}) }),
      coupure: x => ({ kind: "coupure", sil: +(x.sil * 0.04).toFixed(2) }),
      ajout: x => ({ kind: "ajout", heard: x.heard, ...(x.start ? { start: true } : {}) })
    };
    // écarts qui expliquent tout le mot (mémorisation) : ils remplacent ce que le décodage avait trouvé sur ce mot
    const WHOLE = new Set(["mot-oublie", "change", "debut", "debut-oublie", "fin", "fin-oubliee", "mutashabih", "ordre"]);
    // plusieurs morceaux changés dans le même mot : un seul « mot changé », pour retrouver le mot entier qu'il a dit
    const ch = new Map(); for (const x of gp) if (x.kind === "change" || x.kind === "debut") { if (!ch.has(x.w)) ch.set(x.w, { ...x, pairs: [] }); ch.get(x.w).pairs.push([x.heard, x.expected]); }
    gp = gp.filter(x => x.kind !== "change" && x.kind !== "debut").concat([...ch.values()]);
    // le passage d'un verset qui ressemble explique aussi les mots changés ou oubliés qu'il couvre
    const mz = gp.find(x => x.kind === "mutashabih");
    if (mz) gp = gp.filter(x => x === mz || !(["change", "debut", "mot-oublie", "fin", "fin-oubliee", "debut-oublie"].includes(x.kind) && x.w >= mz.w && x.w < mz.w + Math.max(1, mz.span)));
    const rank = x => x.kind === "mutashabih" ? 0 : x.kind === "fin" || x.kind === "debut" ? 1 : 2;
    gp.sort((p, q) => rank(p) - rank(q));
    const zOf = w => { let z = words.find(q => q.w === w); if (!z) { z = { w, text: aw[w], changed: false, heard: "", items: [] }; words.push(z); } return z; };
    for (const x of gp) {
      const it = ITEM[x.kind] && ITEM[x.kind](x); if (!it) continue;
      if (x.u != null) { const p = at(x.u); if (p) it.at = p; it.u = x.u; }
      if (x.ref) it.ref = x.ref; // { user, ref } : à quel point le modèle a entendu autre chose chez toi / la bonne lettre chez lui
      const z = zOf(x.w);
      if (WHOLE.has(x.kind)) {
        if (z.items.some(i => i.kind === "mutashabih" || i.kind === "glisse")) continue; // déjà expliqué par un passage d'un autre verset
        if (x.kind !== "change" || !z.items.some(i => i.kind === "change")) { z.items = z.items.filter(i => ["chadda", "hamza"].includes(i.kind)); z.alt = null; }
        const prev = z.items.find(i => i.kind === "change");
        if (prev && it.kind === "change") { prev.heard += " " + it.heard; prev.expected += " " + it.expected; if (it.word) prev.word = it.word; }
        else z.items.unshift(it);
        z.changed = true;
        // mots suivants couverts par le même écart (fin oubliée, début oublié) : marqués eux aussi
        // (cont : même écart, déjà expliqué sur le premier mot ; le mot est marqué, sans seconde fiche)
        if (["fin", "fin-oubliee", "debut-oublie", "ordre"].includes(x.kind)) for (const w of wordsOf(x)) if (w !== x.w) { const z2 = zOf(w); z2.items = [x.kind === "fin" || x.kind === "ordre" ? { ...it, cont: true } : { kind: "oubli", expected: aw[w], part: x.kind, cont: true }]; z2.changed = true; z2.alt = null; }
      }
      else if (!z.items.some(i => i.kind === it.kind && ((it.u != null && i.u === it.u) || (i.expected === it.expected && i.heard === it.heard)))) z.items.push(it);
    }
    // glissement vers un autre verset, verset sauté… (vus par le suivi, en direct)
    for (const e of I.extra || []) { if (e.w < 0 || e.w >= nw) continue; const z = zOf(e.w); z.items = [e.item, ...z.items.filter(i => !["oubli", "change"].includes(i.kind))]; z.changed = true; z.alt = null; }
    for (let i = words.length - 1; i >= 0; i--) if (!words[i].items.length) words.splice(i, 1);
    words.sort((p, q) => p.w - q.w);
    // nature des mots (pour juger des arrêts), et mots dits à la place
    const needM = bords.some(b => b.sil >= 6) || words.some(z => z.changed);
    const M = needM ? await getMorpho() : null;
    const pz = bords.map(b => [b.w, b.sil, b.rep ? 1 : 0, M && boundWord(morphOf(M, s, a, b.w)) ? 1 : 0]);
    // un autre mot du Coran ? (souvent : un verset qui ressemble)
    if (words.some(z => z.changed && z.heard)) {
      const L = lexicon();
      for (const z of words) {
        if (!z.changed || !z.heard || z.items.some(i => ["mutashabih", "glisse", "fin", "fin-oubliee", "debut-oublie"].includes(i.kind))) continue;
        let hit = L.get(z.heard);
        if (!hit) { // le plus proche, s'il est vraiment proche
          let best = null, bd = 3;
          for (const [k, v] of L) { if (Math.abs(k.length - z.heard.length) > 2) continue; const e = VX.editDistance(k, z.heard); if (e < bd) { bd = e; best = v; } }
          if (best && bd <= 1) hit = best;
        }
        if (hit && !(hit[0] === s && hit[1] === a && hit[2] === z.w)) {
          const hw = verseWords(hit[0], hit[1])[hit[2]];
          if (hw && hw[1] !== W[z.w][1]) z.alt = { s: hit[0], a: hit[1], w: hit[2], text: hw[2], m: M ? morphOf(M, hit[0], hit[1], hit[2]) : null, m0: M ? morphOf(M, s, a, z.w) : null };
        }
      }
    }
    for (const z of words) if (z.alt || z.items.some(i => MEMO_KINDS.includes(i.kind))) z.memo = true;
    // où est chaque mot dans le son (trames de 40 ms) : pour réécouter ce que tu as dit
    let wf = null;
    if (al) {
      wf = Array.from({ length: nw }, () => null);
      for (let k = 0; k < units.ids.length; k++) {
        const w = units.word[k]; if (al.on[k] < 0 || al.skipped[k] || w < 0 || w >= nw) continue;
        if (!wf[w]) wf[w] = [al.on[k], al.end[k]]; else wf[w][1] = Math.max(wf[w][1], al.end[k]);
      }
    }
    return { words, dur, aw, pz, wf, tempo, ref: !!ref };
  }

  // mots d'un verset en écriture phonétique, sans les durées (pour comparer deux passages)
  const phonCache = new Map();
  function phonWords(s, a) {
    const k = s + ":" + a; let v = phonCache.get(k);
    if (!v) { v = verseWords(s, a).map(x => collapse(x[1])); phonCache.set(k, v); if (phonCache.size > 400) phonCache.delete(phonCache.keys().next().value); }
    return v;
  }
  // Glissement : il récitait le verset A (dernier mot sûr wA), et le suivi l'entend maintenant dans le verset B, entré au
  // mot b0 et arrivé au mot b1. C'est un glissement si les mots qu'il vient de dire dans A sont aussi ceux de B juste avant
  // l'endroit où il est entré : il a pris la suite de B. Renvoie { k : mots communs, divA, divB } ou null.
  function shared(A, wA, B, b0, b1) {
    const PA = phonWords(A.s, A.a), PB = phonWords(B.s, B.a);
    let best = null;
    for (const da of [wA, wA - 1, wA + 1]) {
      if (da < 0 || da >= PA.length) continue;
      for (let eb = Math.min(PB.length - 2, Math.max(b0, b1) - 1); eb >= Math.max(0, b0 - 3); eb--) {
        let k = 0, ch = 0;
        while (da - k >= 0 && eb - k >= 0 && PA[da - k] === PB[eb - k]) { ch += PA[da - k].length; k++; }
        if (!k) continue;
        // il faut que la suite diffère vraiment : le mot d'après dans A n'est pas celui d'après dans B
        if (da + 1 < PA.length && PA[da + 1] === PB[eb + 1]) continue;
        const sc = k * 100 + ch - Math.abs(eb + 1 - b0) * 5;
        if (!best || sc > best.sc) best = { k, ch, sc, divA: da + 1, divB: eb + 1 };
      }
    }
    if (!best || !(best.k >= 2 || best.ch >= 6)) return null;
    return best;
  }
  // deux versets qui commencent pareil (le suivi ne peut pas savoir lequel est récité)
  function sameStart(s, a, b, n = 2) {
    const A = phonWords(s, a), B = phonWords(s, b);
    for (let k = 0; k < Math.min(n, A.length, B.length); k++) if (A[k] !== B[k]) return false;
    return true;
  }

  return { analyze, lexicon, lexNear, verseWords, phonWords, shared, sameStart, findPhrase };
}
