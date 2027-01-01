import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const asset = (path) =>
  readFileSync(new URL("../public" + path, import.meta.url));
const origin = "https://hisab.example";

function worker({ online = false } = {}) {
  const events = {},
    cached = new Map(),
    removed = [],
    shown = [],
    focused = [],
    opened = [],
    navigated = [];
  const cache = {
    async addAll(paths) {
      for (const path of paths)
        cached.set(new URL(path, origin).href, asset(path));
    },
    async match(request) {
      const key =
        typeof request === "string"
          ? new URL(request, origin).href
          : request.url;
      return cached.get(key);
    },
    async put(request, response) {
      const key =
        typeof request === "string"
          ? new URL(request, origin).href
          : request.url;
      cached.set(key, response);
    },
  };
  const self = {
    location: { origin },
    clients: {
      claim() {},
      async matchAll() {
        return [
          {
            url: origin + "/overview",
            focus: async () => focused.push(true),
            navigate: async (url) => navigated.push(url),
          },
        ];
      },
      async openWindow(url) {
        opened.push(url);
      },
    },
    registration: {
      async showNotification(title, options) {
        shown.push({ title, options });
      },
    },
    addEventListener(key, handler) {
      events[key] = handler;
    },
    skipWaiting() {},
  };
  let fetchCount = 0;
  runInNewContext(asset("/sw.js").toString(), {
    URL,
    Response,
    self,
    caches: {
      open: async () => cache,
      keys: async () => ["other", "hisab-v1", "hisab-v2", "hisab-v3"],
      delete: async (key) => removed.push(key),
    },
    fetch: async (request) => {
      fetchCount++;
      if (!online) throw Error("offline");
      const url = typeof request === "string" ? request : request.url;
      const body = "live:" + new URL(url, origin).pathname;
      return {
        ok: true,
        body,
        clone() {
          return { ok: true, body };
        },
      };
    },
  });
  async function lifecycle(name) {
    await new Promise((resolve) => events[name]({ waitUntil: resolve }));
  }
  function request(url, mode = "navigate", method = "GET") {
    let response;
    events.fetch({
      request: {
        url: new URL(url, origin).href,
        mode,
        method,
        headers: { get() {} },
      },
      respondWith: (value) => (response = value),
    });
    return response;
  }
  async function fire(name, event) {
    let pending;
    events[name]({
      ...event,
      waitUntil: (promise) => (pending = promise),
    });
    await pending;
  }
  return {
    events,
    cached,
    removed,
    shown,
    focused,
    opened,
    navigated,
    lifecycle,
    request,
    fire,
    setOnline(value) {
      online = value;
    },
    fetchCount: () => fetchCount,
  };
}

test("standalone launch and declared PNG sizes", () => {
  const manifest = JSON.parse(asset("/manifest.webmanifest"));
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, "/overview");
  assert.equal(manifest.scope, "/");
  assert.ok(manifest.icons.some((i) => i.purpose === "maskable"));
  for (const icon of manifest.icons.filter((i) => i.type === "image/png")) {
    const file = asset(icon.src);
    assert.equal(
      file.readUInt32BE(16) + "x" + file.readUInt32BE(20),
      icon.sizes,
    );
  }
});

test("offline navigation uses only public assets and ignores API calls", async () => {
  const w = worker({ online: false });
  await w.lifecycle("install");
  await w.lifecycle("activate");
  assert.deepEqual(w.removed, ["hisab-v1", "hisab-v2", "hisab-v3"]);
  assert.deepEqual([...w.cached.keys()].sort(), [
    origin + "/icon-192.png",
    origin + "/icon-512.png",
    origin + "/icon.svg",
    origin + "/offline.html",
  ]);
  assert.match(
    (await w.request("/people/private")).toString(),
    /Try again|Reconnect/,
  );
  assert.equal(w.request("https://example.org/api"), undefined);
  assert.equal(w.request("/api/ledger", "cors"), undefined);
  assert.equal(w.request("/api/push/test", "cors"), undefined);
  assert.equal(w.request("/login", "navigate", "POST"), undefined);
});

test("visited pages and static assets stay available offline", async () => {
  const w = worker({ online: true });
  await w.lifecycle("install");
  await w.lifecycle("activate");

  const live = await w.request("/overview");
  assert.equal(live.body, "live:/overview");
  // A visited route is stored so an offline reload renders the cached app shell.
  const script = w.request("/_next/static/chunks/app.js", "cors");
  assert.equal((await script).body, "live:/_next/static/chunks/app.js");
  const cachedCode = w.request("/_next/static/chunks/app.js", "cors");
  assert.equal((await cachedCode).body, "live:/_next/static/chunks/app.js");
  const callsBefore = w.fetchCount();

  w.setOnline(false);
  const reloaded = await w.request("/overview");
  assert.equal(reloaded.body, "live:/overview");
  // An unvisited route falls back to the cached saved ledger page.
  const other = await w.request("/people/anyone");
  assert.equal(other.body, "live:/overview");
  const offlineScript = await w.request("/_next/static/chunks/app.js", "cors");
  assert.equal(offlineScript.body, "live:/_next/static/chunks/app.js");
  // Only the two offline navigations attempted the network; the static chunk
  // and the saved ledger page were served entirely from cache.
  assert.equal(w.fetchCount(), callsBefore + 2);
  // API routes are never intercepted.
  assert.equal(w.request("/api/push/test", "cors"), undefined);
});

test("push notifications render and open the inbox", async () => {
  const w = worker();
  await w.fire("push", {
    data: {
      json: () => ({
        title: "Ali Raza requested payment",
        body: "Rs. 5,000 · “Urgent”",
        url: "/notifications",
        tag: "notice-1",
      }),
    },
  });
  assert.equal(w.shown.length, 1);
  assert.equal(w.shown[0].title, "Ali Raza requested payment");
  assert.equal(w.shown[0].options.body, "Rs. 5,000 · “Urgent”");
  assert.equal(w.shown[0].options.tag, "notice-1");
  assert.equal(w.shown[0].options.data.url, "/notifications");
  assert.equal(w.shown[0].options.icon, "/icon-192.png");

  let closed = false;
  await w.fire("notificationclick", {
    notification: {
      close: () => (closed = true),
      data: { url: "/notifications" },
    },
  });
  assert.equal(closed, true);
  assert.equal(w.focused.length, 1);
  assert.deepEqual(w.navigated, [origin + "/notifications"]);

  // Malformed payloads still show a useful fallback instead of throwing.
  await w.fire("push", {
    data: {
      json: () => {
        throw Error("bad json");
      },
      text: () => "Fallback message",
    },
  });
  assert.equal(w.shown[1].title, "YaraPay");
  assert.equal(w.shown[1].options.body, "Fallback message");
});

test("private routes and recovery tokens never become cache keys", async () => {
  const w = worker({ online: true });
  await w.request("/reset?code=sensitive");
  assert.equal(w.cached.size, 0);
  await w.request("/people/secret");
  assert.equal(w.cached.size, 0);
  await w.fire("notificationclick", {
    notification: { close() {}, data: { url: "https://example.org/" } },
  });
  assert.deepEqual(w.navigated, [origin + "/notifications"]);
});
