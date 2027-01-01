import test from "node:test";
import assert from "node:assert/strict";
import { draftsFor, keepDraft, removeDraft } from "../lib/drafts.ts";

const draft = {
  id: crypto.randomUUID(),
  owner: crypto.randomUUID(),
  contact_id: crypto.randomUUID(),
  kind: "lent",
  amount: 52500,
  day: "2027-01-02",
  currency: "PKR",
  category: "Loan",
  description: "Test loan",
};
test("offline storage isolates owners and reuses a stable transaction ID", () => {
  const data = new Map();
  const store = {
    get length() {
      return data.size;
    },
    key: (i) => [...data.keys()][i],
    getItem: (k) => data.get(k),
    setItem: (k, v) => data.set(k, v),
    removeItem: (k) => data.delete(k),
  };
  keepDraft(draft, store);
  keepDraft(draft, store);
  assert.deepEqual(draftsFor(draft.owner, store), [draft]);
  assert.deepEqual(draftsFor(crypto.randomUUID(), store), []);
  removeDraft(draft, store);
  assert.equal(data.size, 0);
});
test("invalid amounts, dates and shared bill entries cannot become drafts", () => {
  for (const invalid of [
    { amount: 0 },
    { amount: 1.2 },
    { amount: -2 },
    { day: "2027-02-31" },
    { kind: "share" },
  ])
    assert.throws(
      () => keepDraft({ ...draft, ...invalid }, { setItem() {} }),
      /invalid|small/i,
    );
});
