// Rihal — calcul d'un objectif de mémorisation (ou de révision) : pages par jour, par semaine, par mois, et
// répartition jour par jour. Pur calcul, sans affichage (testé à part). Le mushaf de référence est celui de Médine
// (604 pages, 15 lignes par page) ; le poids d'un verset = sa part de la page où il se trouve.
(function (root) {
  const COUNTS = [7,286,200,176,120,165,206,75,129,109,123,111,43,52,99,128,111,110,98,135,112,78,118,64,77,227,93,88,69,60,34,30,73,54,45,83,182,88,75,85,54,53,89,59,37,35,38,29,18,45,60,49,62,55,78,96,29,22,24,13,14,11,11,18,12,12,30,52,52,44,28,28,20,56,40,31,50,40,46,42,29,19,36,25,22,17,19,26,30,20,15,21,11,8,8,19,5,8,8,11,11,8,3,9,5,4,7,3,6,3,5,4,5,6];
  const FIRST = []; { let n = 0; for (const c of COUNTS) { FIRST.push(n); n += c; } }
  const TOTAL = 6236;
  const M = () => root.RIHAL_META;
  const g = (s, a) => FIRST[s - 1] + a - 1;                       // indice global d'un verset (0 à 6235)
  function sa(x) { let s = 1; while (s < 114 && FIRST[s] <= x) s++; return [s, x - FIRST[s - 1] + 1]; }
  // débuts (indices globaux) des pages, juz, hizb ; la dernière valeur vaut TOTAL
  let STARTS = null;
  function starts() {
    if (STARTS) return STARTS;
    const conv = L => { const o = []; for (let i = 0; i < L.length; i += 2) o.push(L[i] === 115 ? TOTAL : g(L[i], L[i + 1])); return o; };
    const rub = conv(M().rub);
    STARTS = { page: conv(M().page), juz: conv(M().juz), rub, hizb: rub.filter((_, i) => i % 4 === 0 || i === rub.length - 1) };
    return STARTS;
  }
  const bsearch = (arr, x) => { let lo = 0, hi = arr.length - 2; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (arr[mid] <= x) lo = mid; else hi = mid - 1; } return lo; };
  const pageOf = x => bsearch(starts().page, x) + 1;               // page (1 à 604)
  const juzOf = x => bsearch(starts().juz, x) + 1;
  const hizbOf = x => bsearch(starts().hizb, x) + 1;
  // poids d'un verset en pages
  function weight(x) { const P = starts().page, p = bsearch(P, x); return 1 / (P[p + 1] - P[p]); }

  // portée d'un objectif -> [premier, dernier] verset (indices globaux)
  function range(type, from, to) {
    from = +from; to = +(to == null ? from : to); if (to < from) [from, to] = [to, from];
    const st = starts();
    switch (type) {
      case "juz": return [st.juz[from - 1], st.juz[to] - 1];
      case "hizb": return [st.hizb[from - 1], st.hizb[to] - 1];
      case "sourate": return [FIRST[from - 1], FIRST[to - 1] + COUNTS[to - 1] - 1];
      case "page": return [st.page[from - 1], st.page[to] - 1];
      default: return [0, TOTAL - 1];
    }
  }
  // ordre de travail : du début vers la fin, ou de la fin vers le début (sourate par sourate, comme on apprend
  // souvent Juz ʿAmma : an-Nâs, al-Falaq… ; dans chaque sourate, les versets restent dans l'ordre)
  function order(g0, g1, dir) {
    const out = [];
    if (dir !== "fin") { for (let x = g0; x <= g1; x++) out.push(x); return out; }
    const [s0] = sa(g0), [s1] = sa(g1);
    for (let s = s1; s >= s0; s--) { const a = Math.max(g0, FIRST[s - 1]), b = Math.min(g1, FIRST[s - 1] + COUNTS[s - 1] - 1); for (let x = a; x <= b; x++) out.push(x); }
    return out;
  }
  // dates (AAAA-MM-JJ) des jours de travail, de start à la fin de la durée ; days : 7 booléens, lundi d'abord
  const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d, 12); };
  function endDate(start, n, unit) {
    const d = parse(start); n = Math.max(1, Math.round(+n || 1));
    if (unit === "mois") { const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); d.setDate(d.getDate() - 1); }
    else d.setDate(d.getDate() + n * (unit === "semaines" ? 7 : 1) - 1);
    return ymd(d);
  }
  function workDays(start, end, days) {
    const out = [], d = parse(start), e = parse(end);
    for (let k = 0; d <= e && k < 4000; k++) { const wd = (d.getDay() + 6) % 7; if (!days || days[wd]) out.push(ymd(d)); d.setDate(d.getDate() + 1); }
    return out;
  }
  // regroupe une suite de versets (indices globaux) en morceaux « sourate s, versets a à b »
  function chunks(list) {
    const out = [];
    for (const x of list) {
      const [s, a] = sa(x), last = out[out.length - 1];
      if (last && last.s === s && a === last.b + 1) { last.b = a; last.n++; last.pages += weight(x); last.p1 = pageOf(x); }
      else out.push({ s, a, b: a, n: 1, pages: weight(x), p0: pageOf(x), p1: pageOf(x) });
    }
    return out;
  }
  // Le plan : chaque jour de travail reçoit la même quantité de pages (à un verset près). Un jour ne coupe pas une
  // sourate à 1 ou 2 versets de sa fin : il la termine.
  function make(o) {
    const [g0, g1] = range(o.type, o.from, o.to);
    const list = o.list || order(g0, g1, o.dir); // o.list : versets restants (objectif recalculé en cours de route)
    const end = endDate(o.start, o.n, o.unit);
    let dates = workDays(o.start, end, o.days);
    if (!dates.length) dates = [o.start];
    const total = list.reduce((t, x) => t + weight(x), 0);
    const per = total / dates.length;
    const days = []; let i = 0, acc = 0;
    dates.forEach((date, d) => {
      const target = per * (d + 1), take = [];
      while (i < list.length && (d === dates.length - 1 || acc + weight(list[i]) / 2 <= target || !take.length && acc < target)) { acc += weight(list[i]); take.push(list[i]); i++; }
      // ne pas laisser 1 ou 2 versets d'une sourate au lendemain
      if (i < list.length && take.length && d < dates.length - 1) {
        const [s] = sa(list[i]); let k = i, n = 0;
        while (k < list.length && sa(list[k])[0] === s && n < 3) { k++; n++; }
        const lastS = sa(take[take.length - 1])[0];
        if (lastS === s && n <= 2 && (k >= list.length || sa(list[k])[0] !== s)) while (i < k) { acc += weight(list[i]); take.push(list[i]); i++; }
      }
      // ni commencer une sourate pour 1 ou 2 versets en fin de journée : elle commencera le lendemain
      if (i < list.length && d < dates.length - 1) {
        const s = sa(list[i])[0]; let t = 0;
        while (t < take.length && sa(take[take.length - 1 - t])[0] === s) t++;
        if (t && t <= 2 && t < take.length) for (let q = 0; q < t; q++) { const x = take.pop(); acc -= weight(x); i--; }
      }
      days.push({ date, verses: take, pages: take.reduce((t, x) => t + weight(x), 0), parts: chunks(take) });
    });
    const perWeekDays = o.days ? o.days.filter(Boolean).length || 7 : 7;
    return {
      g0, g1, end, total, verses: list.length, days,
      perDay: per, perWeek: per * perWeekDays, perMonth: per * perWeekDays * 30.44 / 7, lines: per * 15
    };
  }
  root.RihalPlan = { COUNTS, FIRST, TOTAL, g, sa, pageOf, juzOf, hizbOf, weight, range, order, endDate, workDays, chunks, make, ymd, parse };
})(typeof self !== "undefined" ? self : globalThis);
