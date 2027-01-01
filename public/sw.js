const version = "hisab-v4";
const shell = "/hisab-shell";
const assets = ["/offline.html", "/icon.svg", "/icon-192.png", "/icon-512.png"];

self.addEventListener("install", (event) =>
  event.waitUntil(
    caches
      .open(version)
      .then((cache) => cache.addAll(assets))
      .then(() => self.skipWaiting?.()),
  ),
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
  // API routes and Supabase requests stay live; never cache them.
  if (url.pathname.startsWith("/api/")) return;
  if (assets.includes(url.pathname)) {
    event.respondWith(
      caches
        .open(version)
        .then(
          async (cache) => (await cache.match(url.pathname)) || fetch(request),
        ),
    );
    return;
  }
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(version);
        try {
          const response = await fetch(request);
          if (response.ok) {
            cache.put(request, response.clone());
            // Every app route serves the same client-rendered page, so one
            // saved shell can answer any offline navigation.
            cache.put(shell, response.clone());
          }
          return response;
        } catch {
          return (
            (await cache.match(request)) ||
            (await cache.match(shell)) ||
            (await cache.match("/overview")) ||
            (await cache.match("/")) ||
            (await cache.match("/offline.html")) ||
            new Response("Reconnect to open Hisab.", {
              headers: { "Content-Type": "text/plain" },
            })
          );
        }
      })(),
    );
    return;
  }
  const cacheable =
    url.pathname.startsWith("/_next/static/") ||
    /\.(?:js|css|woff2?|png|svg|jpg|jpeg|webp|ico)$/.test(url.pathname);
  if (cacheable) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(version);
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok) cache.put(request, response.clone());
        return response;
      })(),
    );
  }
});

self.addEventListener("push", (event) => {
  let data = {
    title: "Hisab",
    body: "You have a new ledger update.",
    url: "/notifications",
    tag: "hisab",
  };
  try {
    if (event.data) data = { ...data, ...event.data.json() };
  } catch {
    try {
      if (event.data) data.body = event.data.text();
    } catch {
      /* Keep the default message. */
    }
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Hisab", {
      body: data.body || "",
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      tag: data.tag || "hisab",
      renotify: true,
      data: { url: data.url || "/notifications" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(
    event.notification.data?.url || "/notifications",
    self.location.origin,
  ).href;
  event.waitUntil(
    (async () => {
      const clients = await self.clients.matchAll({
        type: "window",
        includeUncontrolled: true,
      });
      for (const client of clients) {
        if (new URL(client.url).origin !== self.location.origin) continue;
        if ("focus" in client) await client.focus();
        if ("navigate" in client) {
          try {
            await client.navigate(target);
          } catch {
            /* Focus is enough if navigation is blocked. */
          }
        }
        return;
      }
      if (self.clients.openWindow) await self.clients.openWindow(target);
    })(),
  );
});
