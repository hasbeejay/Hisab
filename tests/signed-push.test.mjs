import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import ts from "typescript";

const require = createRequire(import.meta.url);

test("signed dispatch loads the saved notice and sends only to its owner", async (t) => {
  const id = randomUUID(),
    owner = randomUUID(),
    secret = randomUUID();
  const env = process.env;
  const oldLoader = require.extensions[".ts"];
  const webPush = require.resolve("web-push");
  const original = require.cache[webPush];
  t.after(() => {
    process.env = env;
    if (original) require.cache[webPush] = original;
    else delete require.cache[webPush];
    if (oldLoader) require.extensions[".ts"] = oldLoader;
    else delete require.extensions[".ts"];
  });
  process.env = {
    ...env,
    NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "fake",
    SUPABASE_SERVICE_ROLE_KEY: "fake",
    NEXT_PUBLIC_VAPID_PUBLIC_KEY: "fake",
    VAPID_PRIVATE_KEY: "fake",
    PUSH_WEBHOOK_SECRET: secret,
  };
  // Resolve the same extensionless TS imports as Next in this isolated test process.
  require.extensions[".ts"] = (module, file) =>
    module._compile(
      ts.transpileModule(readFileSync(file, "utf8"), {
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.CommonJS,
        },
      }).outputText,
      file,
    );
  const sent = [];
  require.cache[webPush] = {
    loaded: true,
    exports: {
      setVapidDetails() {},
      sendNotification: async (_, data) => sent.push(JSON.parse(data)),
    },
  };
  const fetch = t.mock.method(globalThis, "fetch", async (input) => {
    const url = new URL(input.url || input);
    if (url.pathname.endsWith("/notifications")) {
      assert.equal(url.searchParams.get("id"), "eq." + id);
      return Response.json([
        {
          id,
          owner_id: owner,
          actor_name: "Ali",
          event: "lent you money",
          amount: 500000,
          currency: "PKR",
          seen: false,
        },
      ]);
    }
    assert.equal(url.searchParams.get("owner_id"), "eq." + owner);
    return Response.json([{ endpoint: "https://fcm.googleapis.com/test" }]);
  });
  const { POST } = require("../app/api/push/notify/route.ts");
  const request = (age, token = secret) => {
    const payload = id + ":" + (Math.floor(Date.now() / 1000) - age);
    return POST(
      new Request("https://localhost/api/push/notify", {
        method: "POST",
        headers: {
          "X-YaraPay-Signature": createHmac("sha256", token)
            .update(payload)
            .digest("hex"),
        },
        body: JSON.stringify({ payload }),
      }),
    );
  };
  assert.equal((await request(180)).status, 401);
  assert.equal((await request(0, "bad")).status, 401);
  assert.equal(fetch.mock.callCount(), 0);
  assert.equal((await (await request(0)).json()).sent, 1);
  assert.equal(sent[0].title, "Ali lent you money");
  assert.equal(sent[0].body, "Rs. 5,000");
});
