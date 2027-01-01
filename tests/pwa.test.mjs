import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const asset = (path) =>
  readFileSync(new URL("../public" + path, import.meta.url));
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
  const events = {},
    stored = new Map(),
    removed = [];
  const cache = {
    async addAll(paths) {
      for (const path of paths) stored.set(path, asset(path));
    },
    async match(path) {
      return stored.get(path);
    },
  };
  const origin = "https://hisab.example";
  const self = {
    location: { origin },
    clients: { claim() {} },
    addEventListener(key, handler) {
      events[key] = handler;
    },
  };
  let online = false;
  runInNewContext(asset("/sw.js").toString(), {
    URL,
    self,
    caches: {
      open: async () => cache,
      keys: async () => ["other", "hisab-v1", "hisab-v2", "hisab-v3"],
      delete: async (key) => removed.push(key),
    },
    fetch: async () => {
      if (!online) throw Error("offline");
      return "live";
    },
  });
  for (const name of ["install", "activate"])
    await new Promise((resolve) => events[name]({ waitUntil: resolve }));
  assert.deepEqual(removed, ["hisab-v1", "hisab-v2"]);
  assert.deepEqual([...stored.keys()].sort(), [
    "/icon-192.png",
    "/icon-512.png",
    "/icon.svg",
    "/offline.html",
  ]);
  function request(url, mode = "navigate", method = "GET") {
    let response;
    events.fetch({
      request: { url: new URL(url, origin).href, mode, method },
      respondWith: (value) => (response = value),
    });
    return response;
  }
  assert.match((await request("/people/private")).toString(), /Try again/);
  assert.equal(request("https://example.org/api"), undefined);
  assert.equal(request("/api/ledger", "cors"), undefined);
  assert.equal(request("/login", "navigate", "POST"), undefined);
  online = true;
  assert.equal(await request("/overview"), "live");
  assert.equal(stored.size, 4);
});
