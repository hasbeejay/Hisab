const version = "hisab-v2";
const assets = ["/offline.html", "/icon.svg", "/icon-192.png", "/icon-512.png"];
self.addEventListener("install", (event) =>
  event.waitUntil(caches.open(version).then((cache) => cache.addAll(assets))),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (/^hisab-v\d+$/.test(key) && key !== version)
          await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || request.method !== "GET") return;
  if (assets.includes(url.pathname))
    event.respondWith(
      caches
        .open(version)
        .then(
          async (cache) => (await cache.match(url.pathname)) || fetch(request),
        ),
    );
  else if (request.mode === "navigate")
    event.respondWith(
      fetch(request).catch(async () => {
        const cache = await caches.open(version);
        return (
          (await cache.match("/offline.html")) ||
          new Response("Reconnect to open Hisab.", {
            headers: { "Content-Type": "text/plain" },
          })
        );
      }),
    );
});
