import { draftPrefix } from "./drafts";
import { accountName, loginIdentifier } from "./identity";
import { createClient } from "@supabase/supabase-js";
import { type Entry } from "./ledger";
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
    type: "request" | "payment" | "transaction";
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
export type AccountState = {
  status: "active" | "pending" | "suspended";
  purge_after: string | null;
  tour_pending: boolean;
};
export type Data = {
  state?: AccountState;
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
const cachePrefix = "hisab-offline-v1:";

export function clearOfflineCache() {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const key = localStorage.key(i);
      if (key?.startsWith(cachePrefix) || key?.startsWith(draftPrefix))
        localStorage.removeItem(key);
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

export async function read(): Promise<Data> {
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
    requireOnline();
    async function all(table: string) {
      const rows: unknown[] = [];
      for (let i = 0; ; i += 500) {
        const { data, error, count } = await db!
          .from(table)
          .select("*", { count: "exact" })
          .order(
            ["profiles", "account_states"].includes(table) ? "owner_id" : "id",
          )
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
      states,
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
        "account_states",
      ].map(all),
    );
    const state = states[0] as AccountState | undefined;
    if (state && state.status !== "active") {
      clearOfflineCache();
      return {
        state,
        profile: null,
        contacts: [],
        transactions: [],
        expenses: [],
        expense_participants: [],
      };
    }
    const archived = new Set(
      (paid as { id: string; repayment_id: string | null }[]).flatMap((x) => [
        x.id,
        x.repayment_id,
      ]),
    );
    for (const e of transactions as Entry[]) e.archived = archived.has(e.id);
    const data = {
      state,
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
        if (cached?.data?.profile?.owner_id === user.id)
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
export async function saveTheme(owner: string, theme: string) {
  requireOnline();
  const { error } = await db!
    .from("profiles")
    .update({ theme })
    .eq("owner_id", owner)
    .select("theme")
    .single();
  if (error) throw Error(error.message);
  try {
    const key = cachePrefix + owner;
    const snapshot = JSON.parse(localStorage.getItem(key) ?? "null");
    if (snapshot?.data?.profile?.owner_id === owner) {
      snapshot.data.profile.theme = theme;
      localStorage.setItem(key, JSON.stringify(snapshot));
    }
  } catch {
    /* Offline storage is optional. */
  }
}

export async function save(
  table: "profiles" | "contacts" | "transactions" | "expenses",
  op: Action,
  id: string,
  values: Record<string, unknown>,
  parts: Part[] = [],
) {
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
}

export async function markPaid(e: Entry) {
  const now = new Date(),
    day = new Date(+now - now.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 10);
  requireOnline();
  const { error } = await db!.rpc("mark_paid", {
    entry_id: e.id,
    expected_amount: e.amount,
    paid_day: day,
  });
  if (error) throw Error(error.message);
}

export async function updateLogin(
  username: string,
  password: string,
  previous?: string,
) {
  const name = username.trim().toLowerCase();
  const email =
    name && name !== previous ? loginIdentifier(name, true) : undefined;
  if (password && password.length < 8)
    throw Error("Use at least 8 characters for the password.");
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
export async function markRead(ids: string[]) {
  if (!ids.length) return;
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
export async function sendLedgerAction(a: LedgerAction) {
  requireOnline();
  const { error } = await db!.rpc("ledger_action", a);
  if (error) throw Error(error.message);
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
