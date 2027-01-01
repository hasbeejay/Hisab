import { createClient } from "@supabase/supabase-js";
import { type Entry, split } from "./ledger";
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
  friendships?: Friendship[];
  notifications?: Notice[];
  profile: Profile | null;
  contacts: Contact[];
  transactions: Entry[];
  expenses: Bill[];
  expense_participants: Part[];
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
  return {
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
export async function read(demo: boolean): Promise<Data> {
  if (demo) {
    if (!sessionStorage.getItem(storage))
      sessionStorage.setItem(storage, JSON.stringify(sample()));
    return JSON.parse(sessionStorage.getItem(storage)!);
  }
  if (!db)
    throw Error("Configure Supabase in .env.local to use live accounts.");
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) {
    location.replace("/login");
    throw Error("Sign in to continue.");
  }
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
  ] = await Promise.all(
    [
      "profiles",
      "contacts",
      "transactions",
      "expenses",
      "expense_participants",
      "friendships",
      "notifications",
    ].map(all),
  );
  return {
    friendships,
    notifications,
    profile: profiles[0] ?? null,
    contacts,
    transactions,
    expenses,
    expense_participants,
  } as Data;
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
  if (table === "profiles") d.profile = values as Profile;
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
