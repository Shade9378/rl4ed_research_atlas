const prefix = "atlas:" + self.registration.scope + ":";
const current = prefix + VERSION;
const paths = new Map(
  FILES.map((path) => [new URL(path, self.registration.scope).href, path]),
);
paths.set(self.registration.scope, "index.html");

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(current).then((cache) =>
      cache.addAll(
        FILES.map(
          (path) =>
            new Request(new URL(path, self.registration.scope), {
              cache: "reload",
            }),
        ),
      ),
    ),
  );
});
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith(prefix) && key !== current) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  url.search = "";
  const path = paths.get(url.href);
  if (event.request.method !== "GET" || !path) return;
  event.respondWith(
    (async () => {
      const cache = await caches.open(current);
      return (
        (await cache.match(new URL(path, self.registration.scope))) ||
        fetch(event.request)
      );
    })(),
  );
});
