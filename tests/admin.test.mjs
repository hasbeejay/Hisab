import { test } from "node:test";
import assert from "node:assert/strict";
import { GET, POST } from "../app/api/yara-admin/route.ts";

test("admin routes verify identity, account status, protected targets and audit actor", async (t) => {
  const admin = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  const other = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  process.env.YARAPAY_ADMIN_IDS = admin;
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://test.invalid";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-only";
  let id = other,
    status = "active",
    action;
  t.mock.method(globalThis, "fetch", async (url, init) => {
    const path = new URL(url).pathname;
    if (path === "/auth/v1/user") return Response.json({ id });
    if (path === "/rest/v1/account_states") return Response.json({ status });
    if (path === "/rest/v1/rpc/admin_report")
      return Response.json({ users: [], events: [] });
    if (
      path === "/rest/v1/rpc/change_account" ||
      path === "/rest/v1/rpc/admin_control"
    ) {
      action = JSON.parse(init.body);
      return Response.json(null);
    }
    throw Error(path);
  });
  const req = (target) =>
    new Request("https://app.invalid/api/yara-admin", {
      method: target ? "POST" : "GET",
      headers: { authorization: "Bearer test" },
      body: target
        ? JSON.stringify({ operation: "suspend", target })
        : undefined,
    });
  assert.equal((await GET(req())).status, 403);
  id = admin;
  status = "pending";
  assert.equal((await GET(req())).status, 403);
  status = "active";
  assert.equal((await GET(req())).status, 200);
  assert.equal((await POST(req(admin))).status, 403);
  assert.equal(action, undefined);
  assert.equal((await POST(req(other))).status, 200);
  assert.deepEqual(action, {
    operation: "suspend",
    target: other,
    administrator: admin,
  });
  const remove = (target, confirmation) =>
    new Request("https://app.invalid/api/yara-admin", {
      method: "POST",
      headers: { authorization: "Bearer test" },
      body: JSON.stringify({ target, operation: "remove", confirmation }),
    });
  assert.equal((await POST(remove(other))).status, 400);
  assert.equal((await POST(remove(admin, "admin@yarapay"))).status, 403);
  assert.equal((await POST(remove(other, "example@yarapay"))).status, 200);
  assert.deepEqual(action, {
    operation: "remove",
    target: other,
    confirmation: "example@yarapay",
    administrator: admin,
  });
});
