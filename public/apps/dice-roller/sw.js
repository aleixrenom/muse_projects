/**
 * Dice roller service worker: offline support scoped to
 * /apps/dice-roller/. The app shell and its assets are cached at
 * runtime (stale-while-revalidate), so a first online visit is enough
 * to roll offline afterwards. Bump CACHE_NAME to drop old caches.
 */
const CACHE_NAME = "dice-roller-v1";
const APP_SHELL = [
  "/apps/dice-roller/",
  "/apps/dice-roller/manifest.webmanifest",
  "/apps/dice-roller/icon.svg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  // Page navigations and shared build assets both serve the app offline.
  const isAppPage = url.pathname.startsWith("/apps/dice-roller/");
  const isAsset = url.pathname.startsWith("/assets/");
  if (!isAppPage && !isAsset) return;

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      const cached = await cache.match(event.request);
      const network = fetch(event.request)
        .then((response) => {
          if (response.ok) void cache.put(event.request, response.clone());
          return response;
        })
        .catch(() => cached);
      return cached ?? network;
    }),
  );
});
