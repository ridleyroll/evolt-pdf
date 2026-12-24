// Gerado por montar.mjs. Guarda o app no aparelho para abrir sem internet.
const VERSAO = "evolt-pdf-11863e59d3c2"
const ARQUIVOS = ["./","app.js","estilo.css","icone-180.png","icone-192.png","icone-512.png","licenca.html","manifest.webmanifest","motor.js","mupdf/LICENSE","mupdf/mupdf-wasm.js","mupdf/mupdf-wasm.wasm","mupdf/mupdf.js"]
self.addEventListener("install", (e) => e.waitUntil(caches.open(VERSAO).then((c) => c.addAll(ARQUIVOS.map((a) => new Request(a, { cache: "reload" })))).then(() => self.skipWaiting())))
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("evolt-pdf-") && k !== VERSAO).map((k) => caches.delete(k)))).then(() => self.clients.claim())))
self.addEventListener("fetch", (e) => {
	const u = new URL(e.request.url)
	if (e.request.method !== "GET" || u.origin !== location.origin) return
	if (u.pathname.endsWith("/index.html")) u.pathname = u.pathname.slice(0, -10)
	e.respondWith(caches.open(VERSAO).then((c) => c.match(u.href, { ignoreSearch: true })).then((r) => r || fetch(e.request)))
})
