/* eslint-disable no-restricted-globals, no-undef */
// The service worker. The build (build/ServiceWorkerPlugin.js) fills in the two placeholders below:
// the files of the build, which are kept for offline use, and a version that changes when any of them does.
const VERSION = "__VERSION__";
const PRECACHE = __PRECACHE__;
const CACHE = `folktabs-${VERSION}`;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(PRECACHE.map((url) => new Request(url, { cache: "reload" }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("folktabs-") && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    //the page: the network when there is one, so a new version shows up; the kept page offline.
    //The url's query holds the player's state, which does not change the page.
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put("./", copy));
          return response;
        })
        .catch(() => caches.match("./", { ignoreSearch: true }).then((cached) => cached || caches.match("index.html"))),
    );
    return;
  }

  //everything else: what is kept, else the network (and keep that, for the next time)
  event.respondWith(
    caches.match(request).then((cached) => cached || fetch(request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(request, copy));
      }
      return response;
    })),
  );
});
