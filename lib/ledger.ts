export const labels = {
  lent: "Money lent",
  borrowed: "Money borrowed",
  paid: "I paid for them",
  covered: "They paid for me",
  received: "Repayment received",
  repaid: "Repayment made",
  share: "Shared expense",
};
export type Kind = keyof typeof labels;
export type Entry = {
  bank?: string | null;
  archived?: boolean;
  origin?: string | null;
  id: string;
  contact_id: string;
  kind: Kind;
  amount: number;
  category: string;
  description: string;
  day: string;
  created_at: string;
  expense_id?: string | null;
  direction?: number;
};
export const categories = [
  "Food and drinks",
  "Transport",
  "Shopping",
  "Travel",
  "Entertainment",
  "Loan",
  "Repayment",
  "Other",
];
export function minor(s: string) {
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(s))
    throw Error("Enter an amount with up to two decimal places.");
  const [a, b = ""] = s.split(".");
  return Number(a) * 100 + Number(b.padEnd(2, "0"));
}
export function decimal(n: number) {
  return (
    Math.floor(Math.abs(n) / 100) +
    "." +
    String(Math.abs(n) % 100).padStart(2, "0")
  );
}
export function signed(e: Entry) {
  return (
    e.amount *
    (e.kind === "share"
      ? e.direction!
      : ["lent", "paid", "repaid"].includes(e.kind)
        ? 1
        : -1)
  );
}
export function add(a: number, b: number) {
  if (!Number.isSafeInteger(a + b))
    throw Error("Ledger exceeds display range.");
  return a + b;
}
export function ledger(entries: Entry[]) {
  // Keep each side before offsetting. The stored ledger uses the owner's
  // receivable sign, while the friend screen shows the amount to send.
  const sides = new Map<
    string,
    { youOwe: number; theyOwe: number; toSend: number }
  >();
  const balances = new Map<string, number>(),
    running = new Map<string, number>();
  const rows = [...entries].sort(
    (a, b) =>
      a.day.localeCompare(b.day) ||
      a.created_at.localeCompare(b.created_at) ||
      a.id.localeCompare(b.id),
  );
  for (const e of rows) {
    const n = add(balances.get(e.contact_id) ?? 0, signed(e));
    const previous = sides.get(e.contact_id);
    let youOwe = previous?.youOwe ?? 0,
      theyOwe = previous?.theyOwe ?? 0;
    if (e.kind === "received") theyOwe = add(theyOwe, -e.amount);
    else if (e.kind === "repaid") youOwe = add(youOwe, -e.amount);
    else if (signed(e) > 0) theyOwe = add(theyOwe, e.amount);
    else youOwe = add(youOwe, e.amount);
    // An overpayment becomes credit. A full repayment clears both sides.
    if (
      youOwe < 0 ||
      theyOwe < 0 ||
      (!n && (e.kind === "received" || e.kind === "repaid"))
    ) {
      youOwe = Math.max(0, -n);
      theyOwe = Math.max(0, n);
    }
    sides.set(e.contact_id, { youOwe, theyOwe, toSend: youOwe - theyOwe });
    balances.set(e.contact_id, n);
    running.set(e.id, n);
  }
  let due = 0,
    owe = 0;
  for (const n of balances.values()) {
    if (n > 0) due = add(due, n);
    else owe = add(owe, -n);
  }
  return { due, owe, sides, running, balances, rows: rows.reverse() };
}
export function split(
  total: number,
  ids: string[],
  payer: string,
  custom?: number[],
) {
  if (
    total <= 0 ||
    ids.length < 2 ||
    !ids.includes("me") ||
    !ids.includes(payer) ||
    new Set(ids).size !== ids.length
  )
    throw Error("Include yourself, the payer and at least one contact.");
  const amounts =
    custom ??
    ids.map(
      (_, i) => Math.floor(total / ids.length) + Number(i < total % ids.length),
    );
  if (
    amounts.length !== ids.length ||
    amounts.some((v) => !Number.isSafeInteger(v) || v < 0) ||
    amounts.reduce(add, 0) !== total
  )
    throw Error("Shares must add up to the bill.");
  return ids.map((id, i) => ({
    id,
    amount: amounts[i],
    change:
      id === "me"
        ? 0
        : payer === "me"
          ? amounts[i]
          : payer === id
            ? -amounts[ids.indexOf("me")]
            : 0,
  }));
}
export function settle(balance: number, amount: number) {
  if (amount <= 0 || amount > Math.abs(balance))
    throw Error("Enter a repayment up to the outstanding amount.");
  return {
    kind: balance > 0 ? ("received" as const) : ("repaid" as const),
    after: balance - Math.sign(balance) * amount,
  };
}

export function amountToPay(e: Entry, balance: number) {
  if (e.kind === "received" || e.kind === "repaid") return 0;
  return Math.min(e.amount, Math.max(0, Math.sign(signed(e)) * balance));
}
