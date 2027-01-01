import test from "node:test";
import assert from "node:assert/strict";
import { formatMinor, pushMessage } from "../lib/push-format.ts";

test("push amounts use minor units and currency labels", () => {
  assert.equal(formatMinor(500000, "PKR"), "Rs. 5,000");
  assert.equal(formatMinor(123456, "PKR"), "Rs. 1,234.56");
  assert.equal(formatMinor(2500, "USD"), "USD 25");
});

test("push messages carry actor, amount, note and a stable tag", () => {
  const message = pushMessage({
    id: "notice-1",
    actor_name: "Ali Raza",
    event: "requested payment",
    amount: 500000,
    currency: "PKR",
    details: { note: "Need it today" },
  });
  assert.deepEqual(message, {
    title: "Ali Raza requested payment",
    body: "Rs. 5,000 · “Need it today”",
    url: "/notifications",
    tag: "notice-1",
  });
});

test("push messages handle missing amounts and long notes", () => {
  const fallback = pushMessage({ actor_name: "", event: "" });
  assert.equal(fallback.title, "YaraPay sent an update");
  assert.equal(fallback.body, "Open YaraPay to see your updated ledger.");
  const long = pushMessage({
    actor_name: "Sara",
    event: "added",
    details: { note: "x".repeat(400) },
  });
  assert.equal(long.body.length, 220);
  assert.equal(long.tag, "hisab");
});

test("push sender limits delivery to HTTPS browser push services", async () => {
  const { allowedPushEndpoint: valid } = await import("../lib/push-format.ts");
  for (const host of [
    "fcm.googleapis.com",
    "web.push.apple.com",
    "updates.push.services.mozilla.com",
  ])
    assert.ok(valid("https://" + host + "/abc"));
  for (const endpoint of [
    "https://localhost/",
    "https://fcm.googleapis.com.example.com/",
    "http://web.push.apple.com/",
    "https://web.push.apple.com:9000/",
    "not a URL",
  ])
    assert.equal(valid(endpoint), false);
});
