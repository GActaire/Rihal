// Rihal — fonctionne hors ligne une fois ouvert
const CACHE = "rihal-v31";
const IMGS = "rihal-img-v1"; // photos des cartes (Wikimedia), gardées pour marcher hors ligne
const MODELS = "rihal-models-v1"; // modèle de reconnaissance (géré par reco.js) + moteur onnxruntime
const ORT = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.24.2/";
const SHELL = ["./", "index.html", "app.js?v=24", "worker.js?v=21", "engine.js?v=21", "search.js?v=20", "reco.js?v=20", "voix.js?v=20", "duree.js?v=20", "analyse.js?v=20", "plan.js?v=20", "data/meta.js?v=20", "ia.js?v=21", "arabe.js?v=24", "ecrit.js?v=1", "data/medine.js?v=20", "data/images.js?v=2", "manifest.json", "favicon.svg", "logo192.png", "logo512.png", "fonts/AmiriQuran.woff", "parler-arabe.html"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {})); self.skipWaiting(); });
self.addEventListener("activate", e => {
  // on garde le modèle ; l'ancien modèle (v7, transformers) et les anciennes versions sont supprimés pour libérer de la place
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== MODELS && k !== IMGS).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  const u = new URL(e.request.url);
  // moteur de calcul (onnxruntime) : gardé sur l'appareil pour marcher hors ligne
  if (u.href.startsWith(ORT)) {
    e.respondWith(caches.open(MODELS).then(c => c.match(e.request).then(m => m || fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; }))));
    return;
  }
  // images des cartes (photos Wikimedia, pictogrammes ARASAAC) : d'abord le cache (hors ligne), sinon internet
  if (u.hostname === "upload.wikimedia.org" || u.hostname === "static.arasaac.org") {
    e.respondWith(caches.open(IMGS).then(c => c.match(e.request, { ignoreVary: true }).then(m => m || fetch(e.request).then(r => { if (r.ok && r.type !== "opaque") c.put(e.request, r.clone()); return r; }))));
    return;
  }
  if (u.origin !== location.origin) return;
  if (u.pathname.includes("/models/")) return; // gros fichiers : reco.js s'en occupe (cache dédié)
  e.respondWith(
    fetch(e.request, { cache: "no-cache" })
      .then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(ca => ca.put(e.request, c)); } return r; })
      .catch(() => caches.match(e.request).then(m => m || caches.match("index.html")))
  );
});
