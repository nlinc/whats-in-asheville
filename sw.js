// Cache only this release's public app shell. Never intercept Firebase/auth/photo requests.
const CACHE_PREFIX = "whats-where-shell-";
const CACHE_NAME = `${CACHE_PREFIX}20261215-arrival-review`;
const ASSETS = [
  "./index.html",
  "./styles.css?v=20261215-arrival-review",
  "./app.js?v=20261215-arrival-review",
  "./firebase-client.js?v=20261215-arrival-review",
  "./firebase-config.js",
  "./pwa.js?v=20261215-arrival-review",
  "./manifest.webmanifest",
  "./icons/app-icon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png"
];
const shellURLs = new Set(ASSETS.map((asset) => new URL(asset, self.registration.scope).href));
const indexURL = new URL("./index.html", self.registration.scope).href;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)));
  // Wait normally; only an explicit Refresh action requests early activation.
});
self.addEventListener("message", (event) => {
  if (event.data?.type === "APPLY_UPDATE") event.waitUntil(self.skipWaiting());
});
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener("fetch", (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  const appNavigation = request.mode === "navigate" && (url.pathname === "/" || url.pathname === "/index.html");
  if (!appNavigation && !shellURLs.has(url.href)) return;
  // Serve one coherent release, including on cold offline starts. The browser
  // checks sw.js for updates independently when opening the app.
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(appNavigation ? indexURL : request);
    return cached || fetch(request);
  })());
});
