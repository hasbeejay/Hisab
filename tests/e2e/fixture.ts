import type { Page } from "@playwright/test";
import type {
  Data,
  Profile,
  Bill,
  Contact,
  Part,
  LedgerAction,
  Action,
} from "../../lib/data";
import {
  type Entry,
  split,
  ledger,
  amountToPay,
  signed,
} from "../../lib/ledger";
const owner = "159567fb-cacb-4147-b218-e07c223f7865";
function sample(): Data {
  const contacts = [
    "Sara Khan",
    "Ali Raza",
    "Maham Shah",
    "Hamza Ahmed",
    "Zoya Malik",
    "Omar Farooq",
  ].map((name, i) => ({
    name,
    id: String(i),
    linked_user_id: i < 2 ? "friend" + i : null,
    phone: null,
    email: null,
    avatar: null,
    notes: null,
    archived: false,
  }));
  const transactions: Entry[] = (
    [
      "paid",
      "borrowed",
      "lent",
      "received",
      "covered",
      "lent",
      "lent",
      "paid",
    ] as const
  ).map((kind, i) => {
    const date = new Date(Date.now() - 86400000 * i);
    return {
      id: String(i),
      linked_user_id: i < 2 ? "friend" + i : null,
      contact_id: ["0", "1", "2", "3", "4", "5", "3", "0"][i],
      kind,
      amount: [2850, 5000, 12000, 1500, 3200, 7500, 6000, 1650][i] * 100,
      day: date.toISOString().slice(0, 10),
      created_at: date.toISOString(),
      description: [
        "Dinner at Kolachi",
        "Weekend trip",
        "Laptop repair",
        "Cash repayment",
        "Grocery run",
        "Course fee",
        "Bike repairs",
        "Coffee and snacks",
      ][i],
      category: [
        "Food and drinks",
        "Travel",
        "Loan",
        "Repayment",
        "Shopping",
        "Loan",
        "Loan",
        "Food and drinks",
      ][i],
    };
  });
  // Example of two obligations offsetting to the same Rs. 12,000 balance.
  transactions[2].amount = 1500000;
  transactions.push({
    ...transactions[2],
    id: "8",
    kind: "covered",
    amount: 300000,
    category: "Travel",
    description: "Train tickets",
    day: transactions[4].day,
    created_at: transactions[4].created_at,
  });
  return {
    username: "hassan_ali",
    notifications: [
      {
        id: "test-request",
        contact_id: "1",
        actor_name: "Ali Raza",
        event: "requested payment",
        kind: null,
        amount: 500000,
        currency: "PKR",
        delta: null,
        seen: false,
        created_at: new Date().toISOString(),
        details: {
          type: "request",
          you_owe: 500000,
          they_owe: 0,
          remaining: -500000,
          note: "I need it today.",
        },
      },
    ],
    profile: {
      owner_id: owner,
      name: "Hassan Ali",
      currency: "PKR",
      theme: "light",
      avatar: null,
    },
    contacts,
    transactions,
    expenses: [],
    expense_participants: [],
  };
}

export async function setupLedger(page: Page, empty = false, state?:Data["state"]) {
  const d = sample();
  if (empty) {
    d.contacts = [];
    d.transactions = [];
    d.notifications = [];
    if (d.profile) d.profile.theme = "dark";
  }
  function save(
    table: "profiles" | "transactions" | "expenses" | "contacts",
    op: Action,
    id: string,
    values: Record<string, unknown>,
    parts: Part[] = [],
  ) {
    if (table === "profiles")
      d.profile = { ...d.profile, ...values } as Profile;
    else {
      const rows = d[table],
        i = rows.findIndex((r) => r.id === id);
      if ((op === "insert") === i >= 0)
        throw Error("Refresh to see the latest changes.");
      const row = {
        created_at: rows[i]?.created_at ?? new Date().toISOString(),
        ...rows[i],
        ...values,
        id,
      };
      if (i >= 0) rows.splice(i, 1);
      if (op !== "delete") rows.push(row as Contact & Entry & Bill);
      if (table === "expenses") {
        d.transactions = d.transactions.filter((t) => t.expense_id !== id);
        d.expense_participants = d.expense_participants.filter(
          (p) => p.expense_id !== id,
        );
        if (op !== "delete") {
          d.expense_participants.push(...parts);
          const b = row as Bill;
          for (const x of split(
            b.amount,
            parts.map((p) => p.contact_id ?? "me"),
            b.payer ?? "me",
            parts.map((p) => p.amount),
          ))
            if (x.change)
              d.transactions.push({
                ...b,
                id: crypto.randomUUID(),
                expense_id: id,
                contact_id: x.id,
                kind: "share",
                direction: Math.sign(x.change),
                amount: Math.abs(x.change),
              });
        }
      }
    }
  }
  function markPaid(e: Entry, day: string) {
    const now = new Date();
    const original = d.transactions.find((x) => x.id === e.id);
    if (!original || original.archived) return;
    const amount = amountToPay(
      original,
      ledger(d.transactions).balances.get(e.contact_id) ?? 0,
    );
    original.archived = true;
    if (amount)
      d.transactions.push({
        id: crypto.randomUUID(),
        contact_id: e.contact_id,
        kind: signed(e) > 0 ? "received" : "repaid",
        day,
        amount,
        archived: true,
        category: "Repayment",
        description: "Paid · " + (e.description || e.category),
        created_at: now.toISOString(),
      });
  }
  function settle(a: LedgerAction) {
    const contact = d.contacts.find((c) => c.id === a.person);
    const sides = ledger(d.transactions).sides.get(a.person);
    if (
      !sides ||
      !contact ||
      -sides.toSend !== a.expected_net ||
      a.value_minor > Math.abs(sides.toSend) ||
      a.value_minor <= 0
    )
      throw Error("Balance changed. Refresh your ledger.");
    if (d.notifications?.some((n) => n.id === a.action_id)) return;
    const request = a.operation === "request",
      time = new Date().toISOString();
    const delta = request
      ? 0
      : a.operation === "received"
        ? -a.value_minor
        : a.value_minor;
    if (a.operation !== "request")
      d.transactions.push({
        id: a.action_id,
        contact_id: a.person,
        day: a.entry_day,
        kind: a.operation,
        description: a.note,
        bank: a.bank_name,
        amount: a.value_minor,
        category: "Repayment",
        created_at: time,
      });
    d.notifications ??= [];
    d.notifications.push({
      id: a.action_id,
      contact_id: a.person,
      actor_name: contact.name,
      event: request ? "Payment request" : "Payment recorded",
      kind: null,
      amount: a.value_minor,
      currency: d.profile!.currency,
      delta,
      seen: true,
      created_at: time,
      details: {
        type: request ? "request" : "payment",
        you_owe: sides.youOwe,
        they_owe: sides.theyOwe,
        remaining: a.expected_net + delta,
        note: a.note,
        bank: a.bank_name,
        sent: true,
      },
    });
  }
  await page.exposeFunction(
    "testLedger",
    (url: string, method: string, body: string) => {
      const u = new URL(url),
        table = u.pathname.split("/").pop()!;
      const v = body ? JSON.parse(body) : {};
      if(table==="account_states")return {json:state?[state]:[],headers:{"content-range":state?"*/1":"*/0"}};
      if(table==="change_account" && state){state.tour_pending=false;state.status=v.operation==="delete"?"pending":"active";return {json:null};}
      const id = v.id ?? u.searchParams.get("id")?.slice(3);
      if (table === "logout" && method === "POST" && u.searchParams.get("scope") === "local")
        return { json: {} };
      if (table === "user")
        return { json: { id: owner, email: "test@accounts.hisab.invalid" } };
      if (method !== "GET") {
        if (table === "ledger_action") settle(v);
        else if (table === "mark_paid")
          markPaid(
            d.transactions.find((x) => x.id === v.entry_id)!,
            v.paid_day,
          );
        else if (table === "write_expense")
          save("expenses", v.op, v.b.id, v.b, v.parts);
        else if (table === "notifications")
          d.notifications?.forEach((n) => (n.seen = true));
        else if (
          table === "contacts" ||
          table === "profiles" ||
          table === "transactions"
        )
          save(
            table,
            method === "POST"
              ? "insert"
              : method === "DELETE"
                ? "delete"
                : "update",
            id,
            v,
          );
        else throw Error("Unexpected mutation " + table);
        return { json: v };
      }
      const rows =
        table === "profiles"
          ? [d.profile]
          : table === "paid_entries"
            ? d.transactions.filter((x) => x.archived)
            : d[table as keyof Data];
      const json = Array.isArray(rows) ? rows : [];
      return { json, headers: { "content-range": "*/" + json.length } };
    },
  );
  await page.addInitScript((id) => {
    localStorage.setItem(
      "sb-hisab-test-auth-token",
      JSON.stringify({
        access_token: "mock",
        refresh_token: "mock",
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        user: { id, email: "test@accounts.hisab.invalid" },
      }),
    );
    const original = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const req = new Request(input, init);
      if (new URL(req.url).origin !== "https://hisab-test.supabase.co")
        return original(input, init);
      if (!navigator.onLine) throw new TypeError("Failed to fetch");
      const mock = (
        window as unknown as {
          testLedger: (
            url: string,
            method: string,
            body: string,
          ) => Promise<ResponseInit & { json: unknown }>;
        }
      ).testLedger;
      const result = await mock(req.url, req.method, await req.text());
      return new Response(JSON.stringify(result.json), result);
    };
  }, owner);
}
