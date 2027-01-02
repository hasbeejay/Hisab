// Explicit opt-in only. Uses a locally running production build and disposable
// accounts. Never pass admin credentials into browser contexts.
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { loginIdentifier } from "../lib/identity.ts";
const env = process.env;
const url = env.NEXT_PUBLIC_SUPABASE_URL;
assert.equal(
  process.argv[2],
  new URL(url).hostname,
  "Pass the target project hostname to opt in",
);
const origin = "http://127.0.0.1:" + Number(env.HISAB_TEST_PORT || 3000);
const client = (key) =>
  createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
const admin = client(env.SUPABASE_SERVICE_ROLE_KEY).auth.admin;
const pub = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const settings = await fetch(url + "/auth/v1/settings", {
  headers: { apikey: pub },
}).then((r) => r.json());
const signup = settings.mailer_autoconfirm === true;
console.log(
  signup
    ? "Testing public signup"
    : "Signup blocked by confirmation. Testing preconfirmed login only.",
);
const users = [];
const contexts = [];
async function ok(query) {
  const { data, error } = await query;
  if (error) throw Error(error.message);
  return data;
}
async function account(name) {
  const username = "qa" + crypto.randomUUID().replaceAll("-", "").slice(0, 18);
  const password = crypto.randomUUID() + "Q3!";
  const email = loginIdentifier(username, true);
  const db = client(pub);
  const { user } = await ok(
    signup
      ? db.auth.signUp({ email, password })
      : admin.createUser({ email, password, email_confirm: true }),
  );
  assert.equal(user.email, email);
  const entry = { db, id: user.id };
  users.push(entry);
  await ok(db.auth.signInWithPassword({ email, password }));

  const context = await chromium.launchPersistentContext("", {
    channel: "chrome",
    ignoreDefaultArgs: ["--disable-background-networking"],
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  contexts.push(context);
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  await page.goto(origin + "/login");
  await page.fill("[name=username]", username);
  await page.fill("[name=password]", password);
  await page.locator("form button").last().click();
  await page.waitForURL("**/onboarding");
  await page.fill("[name=name]", name);
  await page.getByText("Start using YaraPay").click();
  await page.waitForURL("**/overview");
  await page.goto(origin + "/profile");
  await page.getByText("Show my QR").waitFor();
  return Object.assign(entry, { page });
}
try {
  const a = await account("YaraPay QA Alice"),
    b = await account("YaraPay QA Bob");
  console.log("Both mobile browser logins passed");
  await a.page.getByText("Show my QR").click();
  const png = await a.page.locator(".invite svg").screenshot();
  await b.page.evaluate(
    async (src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 480;
      const ctx = canvas.getContext("2d");
      navigator.mediaDevices.getUserMedia = async () => {
        setInterval(() => ctx.drawImage(image, 0, 0, 480, 480), 100);
        return canvas.captureStream(10);
      };
    },
    "data:image/png;base64," + png.toString("base64"),
  );
  await b.page.getByText("Scan QR", { exact: true }).click();
  await b.page.getByText("Connect & sync").click();
  await b.page.getByText(/Connected · Open/).waitFor();
  const contact = async (u) =>
    (await ok(u.db.from("contacts").select("id").single())).id;
  const x = await contact(a),
    y = await contact(b);
  console.log("Rendered QR, simulated camera scan and mutual contacts passed");
  const day = new Date().toISOString().slice(0, 10);
  const net = async (u) =>
    Number((await ok(u.db.from("dashboard").select("net").single())).net);
  async function balances(value) {
    assert.equal(await net(a), value);
    assert.equal(await net(b), 0 - value);
  }
  const tx = a.db.from("transactions");
  const loan = await ok(
    tx
      .insert({
        contact_id: x,
        day,
        currency: "PKR",
        kind: "lent",
        amount: 500000,
        category: "Loan",
      })
      .select("id")
      .single(),
  );
  await balances(500000);
  await ok(
    a.db.from("transactions").update({ amount: 400000 }).eq("id", loan.id),
  );
  await balances(400000);
  const bill = {
    id: crypto.randomUUID(),
    day,
    currency: "PKR",
    amount: 240000,
    category: "Food and drinks",
    description: "QA lunch",
  };
  await ok(
    a.db.rpc("write_expense", {
      op: "insert",
      b: bill,
      parts: [{ amount: 120000 }, { amount: 120000, contact_id: x }],
    }),
  );
  a.bill = bill;
  await balances(520000);
  await ok(a.db.rpc("write_expense", { op: "delete", b: bill, parts: [] }));
  delete a.bill;
  await balances(400000);
  console.log("Mirrored loan, edit, split and deletion passed");
  const action = (u, person, operation, value_minor, expected_net) =>
    ok(
      u.db.rpc("ledger_action", {
        action_id: crypto.randomUUID(),
        person,
        operation,
        value_minor,
        expected_net,
        note: "QA urgent",
        bank_name: operation === "request" ? "" : "QA Bank",
        entry_day: day,
      }),
    );
  await action(a, x, "request", 400000, 400000);
  const inbox = await ok(b.db.from("notifications").select("*"));
  const request = inbox.find((n) => n.details?.note === "QA urgent");
  assert.equal(request.details.remaining, -400000);
  await b.page.locator('a[href="/notifications"]').first().click();
  await b.page.locator("button.row").filter({ hasText: "QA urgent" }).click();
  await b.page
    .getByRole("dialog", { name: "Notification details" })
    .getByText(/Requested.*4,000/)
    .waitFor();
  await b.page.waitForFunction(
    () =>
      !document.querySelector("dialog[open]") ||
      document.querySelector("dialog[open]").textContent.includes("QA urgent"),
  );
  await action(b, y, "repaid", 200000, -400000);
  await balances(200000);
  const received = await ok(
    a.db
      .from("notifications")
      .select("details")
      .eq("event", "reported a payment")
      .single(),
  );
  assert.equal(received.details.remaining, 200000);
  await action(a, x, "received", 200000, 200000);
  await balances(0);
  console.log("Inbox, partial repayment and full settlement passed");
  const r = await fetch(origin + "/api/push/notify", {
    method: "POST",
    headers: {
      authorization: "Bearer " + env.PUSH_WEBHOOK_SECRET,
      "content-type": "application/json",
    },
    body: JSON.stringify({ type: "INSERT", record: request }),
  });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).skipped, "No device subscription.");
  console.log(
    "Local authenticated webhook accepted hosted notification, no device registered",
  );
  if (process.argv.includes("--push")) {
    await b.page.context().grantPermissions(["notifications"], { origin });
    await b.page.goto(origin + "/settings");
    await b.page.getByText("Enable", { exact: true }).click();
    await b.page.locator(".push-msg").waitFor({ timeout: 30000 });
    assert.match(
      await b.page.locator(".push-msg").textContent(),
      /are on for this device/,
    );
    await b.page.getByText("Send test", { exact: true }).click();
    await b.page.getByText(/Test notification sent/).waitFor();
    await b.page.waitForFunction(
      async () =>
        (await (await navigator.serviceWorker.ready).getNotifications())
          .length > 0,
    );
    console.log("Browser received the Web Push test");
    const context = b.page.context();
    await b.page.close();
    // Replay the original request into the local handler with no YaraPay tab open.
    const replay = await fetch(origin + "/api/push/notify", {
      method: "POST",
      headers: {
        authorization: "Bearer " + env.PUSH_WEBHOOK_SECRET,
        "content-type": "application/json",
      },
      body: JSON.stringify({ type: "INSERT", record: request }),
    });
    assert.equal((await replay.json()).sent, 1);
    const worker = context
      .serviceWorkers()
      .find((w) => w.url() === origin + "/sw.js");
    assert.ok(worker);
    const delivered = await worker.evaluate(async (tag) => {
      for (let i = 0; i < 40; i++) {
        const [notice] = await self.registration.getNotifications({ tag });
        if (notice) return { body: notice.body, url: notice.data.url };
        await new Promise((done) => setTimeout(done, 500));
      }
    }, request.id);
    assert.equal(delivered?.url, "/notifications");
    assert.match(delivered.body, /4,000/);
    console.log("Request push received with YaraPay tab closed");
  }
} finally {
  await Promise.allSettled(contexts.map((ctx) => ctx.close()));
  for (const { db, bill } of users) {
    if (bill)
      await ok(db.rpc("write_expense", { op: "delete", b: bill, parts: [] }));
  }
  for (const { db, id } of users)
    await ok(
      db
        .from("transactions")
        .delete()
        .eq("owner_id", id)
        .is("expense_id", null),
    );
  for (const { id } of users) await ok(admin.deleteUser(id));
  console.log("Removed temporary accounts");
}
