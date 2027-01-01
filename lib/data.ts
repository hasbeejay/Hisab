import { accountName, loginIdentifier } from "./identity";
import { createClient } from "@supabase/supabase-js";
import { type Entry, split, amountToPay, signed, ledger } from "./ledger";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
  key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
export const db = url && key ? createClient(url, key) : null;
export type Friendship = {
  id: string;
  sender: string;
  recipient: string;
  sender_name: string;
  recipient_name: string;
  accepted: boolean;
};
export type Notice = {
  details?: {
    type: "request" | "payment";
    you_owe: number;
    they_owe: number;
    remaining: number;
    note: string;
    bank?: string;
    transaction_id?: string;
    sent?: boolean;
  } | null;
  id: string;
  actor_name: string;
  event: string;
  kind: Entry["kind"] | null;
  amount: number | null;
  currency: string | null;
  delta: number | null;
  contact_id: string | null;
  created_at: string;
  seen: boolean;
};
export type Profile = {
  font?: "system" | "rounded" | "serif";
  owner_id?: string;
  friend_code?: string;
  name: string;
  currency: string;
  theme: string;
  avatar: string | null;
};
export type Contact = {
  linked_user_id?: string | null;
  created_at?: string;
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  notes: string | null;
  avatar: string | null;
  archived: boolean;
};
export type Bill = Omit<
  Entry,
  "kind" | "contact_id" | "direction" | "expense_id"
> & { payer: string | null };
export type Part = {
  expense_id: string;
  contact_id: string | null;
  amount: number;
};
export type Data = {
  username?: string;
  friendships?: Friendship[];
  notifications?: Notice[];
  profile: Profile | null;
  contacts: Contact[];
  transactions: Entry[];
  expenses: Bill[];
  expense_participants: Part[];
  offline?: boolean;
  cached_at?: string;
};
export type Action = "insert" | "update" | "delete";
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
        id: "demo-request",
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
const storage = "hisab-demo-v1";
const cachePrefix = "hisab-offline-v1:";

export function clearOfflineCache() {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key?.startsWith(cachePrefix)) localStorage.removeItem(key);
    }
  } catch {
    /* Storage can be unavailable in private browsing. */
  }
}

export function requireOnline() {
  if (typeof navigator !== "undefined" && navigator.onLine === false)
    throw Error("You’re offline. Reconnect to save changes to your ledger.");
}

function isNetworkFailure(err: unknown) {
  const text = err instanceof Error ? err.message : String(err);
  return /failed to fetch|networkerror|network request failed|load failed|fetch failed|timeout/i.test(
    text,
  );
}

export async function read(demo: boolean): Promise<Data> {
  if (demo) {
    if (!sessionStorage.getItem(storage))
      sessionStorage.setItem(storage, JSON.stringify(sample()));
    return JSON.parse(sessionStorage.getItem(storage)!);
  }
  if (!db)
    throw Error("Configure Supabase in .env.local to use live accounts.");
  const {
    data: { session },
  } = await db.auth.getSession();
  const user = session?.user;
  if (!user) {
    location.replace("/login");
    throw Error("Sign in to continue.");
  }
  const key = cachePrefix + user.id;
  try {
    async function all(table: string) {
      const rows: unknown[] = [];
      for (let i = 0; ; i += 500) {
        const { data, error, count } = await db!
          .from(table)
          .select("*", { count: "exact" })
          .order(table === "profiles" ? "owner_id" : "id")
          .range(i, i + 499);
        if (error) throw Error(error.message);
        rows.push(...data);
        if (rows.length === (count ?? 0)) return rows;
        if (data.length < 500)
          throw Error("Ledger changed while loading. Refresh to retry.");
      }
    }
    const [
      profiles,
      contacts,
      transactions,
      expenses,
      expense_participants,
      friendships,
      notifications,
      paid,
    ] = await Promise.all(
      [
        "profiles",
        "contacts",
        "transactions",
        "expenses",
        "expense_participants",
        "friendships",
        "notifications",
        "paid_entries",
      ].map(all),
    );
    const archived = new Set(
      (paid as { id: string; repayment_id: string | null }[]).flatMap((x) => [
        x.id,
        x.repayment_id,
      ]),
    );
    for (const e of transactions as Entry[]) e.archived = archived.has(e.id);
    const data = {
      username: accountName(user.email),
      friendships,
      notifications,
      profile: profiles[0] ?? null,
      contacts,
      transactions,
      expenses,
      expense_participants,
    } as Data;
    try {
      localStorage.setItem(
        key,
        JSON.stringify({ saved_at: new Date().toISOString(), data }),
      );
    } catch {
      /* The ledger still works without the offline snapshot. */
    }
    return data;
  } catch (err) {
    const offline =
      typeof navigator !== "undefined" && navigator.onLine === false;
    if (offline || isNetworkFailure(err)) {
      try {
        const cached = JSON.parse(localStorage.getItem(key) ?? "null") as {
          saved_at?: string;
          data?: Data;
        } | null;
        if (cached?.data)
          return {
            ...cached.data,
            offline: true,
            cached_at: cached.saved_at,
          };
      } catch {
        /* Fall through to the original error. */
      }
    }
    throw err;
  }
}
export async function save(
  demo: boolean,
  table: "profiles" | "contacts" | "transactions" | "expenses",
  op: Action,
  id: string,
  values: Record<string, unknown>,
  parts: Part[] = [],
) {
  if (!demo) {
    requireOnline();
    const q = db!.from(table);
    const result =
      table === "expenses"
        ? await db!.rpc("write_expense", { op, b: { ...values, id }, parts })
        : await (
            op === "insert"
              ? q.insert(table === "profiles" ? values : { ...values, id })
              : op === "delete"
                ? q.delete().eq("id", id)
                : table === "profiles"
                  ? q
                      .update(values)
                      .eq("owner_id", (await db!.auth.getUser()).data.user!.id)
                  : q.update(values).eq("id", id)
          )
            .select()
            .single();
    if (result.error) throw Error(result.error.message);
    return;
  }
  const d = await read(true);
  if (table === "profiles") d.profile = { ...d.profile, ...values } as Profile;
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
  sessionStorage.setItem(storage, JSON.stringify(d));
}

export async function markPaid(demo: boolean, e: Entry) {
  const now = new Date(),
    day = new Date(+now - now.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 10);
  if (!demo) {
    requireOnline();
    const { error } = await db!.rpc("mark_paid", {
      entry_id: e.id,
      expected_amount: e.amount,
      paid_day: day,
    });
    if (error) throw Error(error.message);
    return;
  }
  const d = await read(true);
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
  sessionStorage.setItem(storage, JSON.stringify(d));
}

export async function updateLogin(
  demo: boolean,
  username: string,
  password: string,
  previous?: string,
) {
  const name = username.trim().toLowerCase();
  const email =
    name && name !== previous ? loginIdentifier(name, true) : undefined;
  if (password && password.length < 8)
    throw Error("Use at least 8 characters for the password.");
  if (demo) {
    if (password) throw Error("Use a live account to change passwords.");
    const d = await read(true);
    d.username = name;
    sessionStorage.setItem(storage, JSON.stringify(d));
    return;
  }
  if (!email && !password) return;
  requireOnline();
  const { data, error } = await db!.auth.updateUser({
    ...(email ? { email } : {}),
    ...(password ? { password } : {}),
  });
  if (error) throw Error(error.message);
  if (email && data.user.email !== email)
    throw Error(
      "Username change pending. Check your Supabase email-change settings.",
    );
}
export async function markRead(demo: boolean, ids: string[]) {
  if (!ids.length) return;
  if (demo) {
    const d = await read(true);
    for (const item of d.notifications ?? [])
      if (ids.includes(item.id)) item.seen = true;
    sessionStorage.setItem(storage, JSON.stringify(d));
    return;
  }
  requireOnline();
  for (let i = 0; i < ids.length; i += 100) {
    const { error } = await db!
      .from("notifications")
      .update({ seen: true })
      .in("id", ids.slice(i, i + 100));
    if (error) throw Error(error.message);
  }
}
export type LedgerAction = {
  action_id: string;
  person: string;
  operation: "request" | "received" | "repaid";
  value_minor: number;
  expected_net: number;
  note: string;
  bank_name: string;
  entry_day: string;
};
export async function sendLedgerAction(demo: boolean, a: LedgerAction) {
  if (!demo) {
    requireOnline();
    const { error } = await db!.rpc("ledger_action", a);
    if (error) throw Error(error.message);
    return;
  }
  const d = await read(true),
    contact = d.contacts.find((c) => c.id === a.person);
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
  sessionStorage.setItem(storage, JSON.stringify(d));
}

export async function qrFriend(
  operation: "show" | "preview" | "connect" | "cancel",
  code?: string,
) {
  if (!db) throw Error("Sign in to connect with a friend.");
  requireOnline();
  const { data, error } = await db.rpc("qr_friend", {
    operation,
    code: code ?? null,
  });
  if (error) throw Error(error.message);
  return data as {
    code: string;
    name: string;
    currency: string;
    contact: string;
  };
}
