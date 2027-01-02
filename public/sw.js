const version = "hisab-v15";
const shell = "/hisab-shell";
const assets = ["/offline.html", "/icon.svg", "/icon-192.png", "/icon-512.png"];

self.addEventListener("install", (event) =>
  event.waitUntil(
    caches
      .open(version)
      .then(async (cache) => {
        await cache.addAll(assets);
        // A first visit loads the Next chunks before this worker takes control.
        // Warm the public shell in the same install, without a second reload.
        try {
          const page = await fetch("/overview", { credentials: "omit" });
          if (
            !page.ok ||
            page.redirected ||
            !page.headers.get("content-type")?.includes("text/html")
          )
            return;
          const html = await page.clone().text();
          const chunks = [
            ...new Set(
              Array.from(
                html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g),
                (m) => m[1],
              ),
            ),
          ];
          if (chunks.length) {
            await cache.addAll(chunks);
            await cache.put(shell, page);
          }
        } catch {
          /* Retain the small offline help page on poor connections. */
        }
      })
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
          if (
            response.ok &&
            !url.search &&
            !response.redirected &&
            url.pathname === "/overview"
          ) {
            // Every app route serves the same client-rendered page, so one
            // saved shell can answer any offline navigation.
            await cache.put(shell, response.clone()).catch(() => {});
          }
          return response;
        } catch {
          return (
            (await cache.match(request)) ||
            (await cache.match(shell)) ||
            (await cache.match("/overview")) ||
            (await cache.match("/")) ||
            (await cache.match("/offline.html")) ||
            new Response("Reconnect to open YaraPay.", {
              headers: { "Content-Type": "text/plain" },
            })
          );
        }
      })(),
    );
    return;
  }
  const cacheable = url.pathname.startsWith("/_next/static/");
  if (cacheable) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(version);
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response.ok)
          await cache.put(request, response.clone()).catch(() => {});
        return response;
      })(),
    );
  }
});

self.addEventListener("push", (event) => {
  let data = {
    title: "YaraPay",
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
    self.registration.showNotification(data.title || "YaraPay", {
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
  const target = new URL("/notifications", self.location.origin).href;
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
