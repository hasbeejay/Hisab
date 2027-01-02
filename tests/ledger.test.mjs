import test from "node:test";
import assert from "node:assert/strict";
import { minor, ledger, split, settle, signed } from "../lib/ledger.ts";
test("exact minor units", () => {
  assert.equal(minor("1.15"), 115);
  assert.throws(() => minor("1.005"));
});
test("sign conventions", () =>
  assert.deepEqual(
    ["lent", "borrowed", "paid", "covered", "received", "repaid"].map((kind) =>
      signed({ kind, amount: 1 }),
    ),
    [1, -1, 1, -1, -1, 1],
  ));
test("chronological balances and separate payables", () => {
  const rows = ["lent", "received", "borrowed"].map((kind, i) => ({
    kind,
    id: String(i),
    day: String(i),
    amount: 10 - i,
    contact_id: i === 2 ? "b" : "a",
  }));
  const l = ledger(rows.reverse());
  assert.equal(l.running.get("0"), 10);
  assert.equal(l.due, 1);
  assert.equal(l.owe, 8);
  assert.equal(ledger(rows.slice(1)).owe, 0);
});
test("meal and remainder", () => {
  const ids = ["me", "a", "b", "c"];
  assert.deepEqual(
    split(240000, ids, "me").map((x) => x.change),
    [0, 60000, 60000, 60000],
  );
  assert.equal(split(101, ids, "a")[1].change, -26);
  assert.throws(() => split(100, ids, "me", [10, 10, 10, 10]));
  assert.equal(split(100, ids, "b", [40, 20, 30, 10])[2].change, -40);
});
test("settlement", () => {
  assert.deepEqual(settle(-50, 20), { kind: "repaid", after: -30 });
  assert.equal(settle(50, 50).after, 0);
  assert.throws(() => settle(10, 11));
});
test("friend sides include splits and repayments without netting unrelated people", () => {
  const entries = [
    "borrowed",
    "paid",
    "share",
    "repaid",
    "received",
    "lent",
  ].map((kind, i) => ({
    kind,
    day: "2027-01-01",
    created_at: String(i),
    id: String(i),
    contact_id: i === 5 ? "other" : "friend",
    direction: -1,
    amount: [500, 300, 100, 50, 70, 900][i],
  }));
  const result = ledger(entries);
  assert.deepEqual(result.sides.get("friend"), {
    youOwe: 550,
    theyOwe: 230,
    toSend: 320,
  });
  assert.equal(result.sides.get("other").toSend, -900);
  assert.equal(result.owe, 320);
  assert.equal(result.due, 900);
  const cleared = ledger([
    ...entries,
    { ...entries[3], id: "6", created_at: "6", amount: 320 },
  ]);
  assert.deepEqual(cleared.sides.get("friend"), {
    youOwe: 0,
    theyOwe: 0,
    toSend: 0,
  });
});
import { accountName, loginIdentifier } from "../lib/identity.ts";
import { amountToPay } from "../lib/ledger.ts";
test("username aliases are consistent and support previous email logins", () => {
  assert.equal(accountName(loginIdentifier(" Sara_K ", true)), "sara_k");
  assert.equal(loginIdentifier("SARA_K"), loginIdentifier("sara_k", true));
  assert.equal(loginIdentifier("Sara_K@yarapay"),loginIdentifier("sara_k",true));
  assert.throws(() => loginIdentifier("a@b.com", true));
  assert.equal(loginIdentifier("a@b.com"), "a@b.com");
});
test("paid swipe respects partial settlement and cannot repay a repayment", () => {
  const e = { amount: 500, kind: "borrowed" };
  assert.equal(amountToPay(e, -150), 150);
  assert.equal(amountToPay(e, 100), 0);
  assert.equal(amountToPay(e, -700), 500);
  assert.equal(amountToPay({ ...e, kind: "received" }, -100), 0);
});
