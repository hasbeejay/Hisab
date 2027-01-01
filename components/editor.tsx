import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { z } from "zod";
import { Button } from "./ui/button";
import { type Data, save } from "../lib/data";
import {
  categories,
  decimal,
  labels,
  minor,
  settle,
  split,
  type Kind,
} from "../lib/ledger";
export type Mode = {
  type: "profile" | "contact" | "transaction" | "expense" | "settle";
  id?: string;
  person?: string;
};
const nameSchema = z.string().trim().min(1, "Name is required").max(80);
const avatarSchema = z
  .url({ protocol: /^https$/ })
  .max(500)
  .nullable();
function today() {
  const now = new Date();
  return new Date(+now - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}
export function Editor({
  mode,
  d,
  demo,
  balance,
  close,
  done,
  money,
}: {
  mode: Mode;
  d: Data;
  demo: boolean;
  balance: number;
  close: () => void;
  done: () => void;
  money: (n: number) => string;
}) {
  const { type, id, person } = mode,
    profile = d.profile,
    contact = d.contacts.find((x) => x.id === id),
    bill = d.expenses.find((x) => x.id === id),
    entry = d.transactions.find((x) => x.id === id),
    old = type === "expense" ? bill : entry;
  const [key] = useState(() => id ?? crypto.randomUUID()),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [confirm, setConfirm] = useState(""),
    [kind, setKind] = useState<Kind>(entry?.kind ?? "lent");
  const settlement = type === "settle",
    expense = type === "expense",
    settings = type === "profile",
    personal = settings || type === "contact",
    who = settings ? profile : contact;
  const [amount, setAmount] = useState(
      old ? decimal(old.amount) : settlement ? decimal(balance) : "",
    ),
    [payer, setPayer] = useState(bill?.payer ?? "me"),
    [custom, setCustom] = useState(!!bill);
  const previous = d.expense_participants.filter((p) => p.expense_id === id);
  const [selected, select] = useState([
      "me",
      ...previous.flatMap((p) => (p.contact_id ? [p.contact_id] : [])),
    ]),
    [shares, allocate] = useState<Record<string, string>>(
      Object.fromEntries(
        previous.map((p) => [p.contact_id ?? "me", decimal(p.amount)]),
      ),
    );
  const people = d.contacts.filter(
    (c) =>
      !c.archived ||
      selected.includes(c.id) ||
      person === c.id ||
      entry?.contact_id === c.id,
  );
  const dialog = useRef<HTMLDialogElement>(null),
    pending = useRef(false);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  let previewTone = "",
    preview = "",
    allocations: ReturnType<typeof split> = [];
  function calculate() {
    return split(
      minor(amount),
      selected,
      payer,
      custom ? selected.map((x) => minor(shares[x] ?? "")) : undefined,
    );
  }
  try {
    if (amount && expense) allocations = calculate();
    if (settlement && amount) {
      const n = settle(balance, minor(amount)).after;
      previewTone = n > 0 ? "green" : n < 0 ? "red" : "";
      preview = n
        ? (n > 0 ? "They will owe you " : "You will owe ") + money(Math.abs(n))
        : "Fully settled";
    }
  } catch (err) {
    preview = (err as Error).message;
  }
  const title = settlement
    ? balance > 0
      ? "Record money received"
      : "Record money repaid"
    : settings
      ? profile
        ? "Edit profile"
        : "Welcome to Hisab"
      : (id ? "Edit " : "Add ") + type;
  async function submit(form: HTMLFormElement, remove = false) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const fd = new FormData(form),
        get = (k: string) => String(fd.get(k) ?? "").trim();
      const op = remove ? "delete" : id ? "update" : "insert";
      if (remove)
        await save(demo, expense ? "expenses" : "transactions", op, key, {});
      else if (personal) {
        const common = {
          name: nameSchema.parse(get("name")),
          avatar: avatarSchema.parse(get("avatar") || null),
        };
        if (settings)
          await save(demo, "profiles", profile ? "update" : "insert", key, {
            ...common,
            theme: get("theme"),
            currency: get("currency") || profile?.currency,
          });
        else
          await save(demo, "contacts", op, key, {
            ...common,
            phone: get("phone") || null,
            email: z
              .email()
              .nullable()
              .parse(get("email") || null),
            notes: get("notes") || null,
            archived: fd.has("archived"),
          });
      } else {
        const n = minor(amount);
        if (!n) throw Error("Amount must be positive.");
        const base = {
          amount: n,
          category: z.enum(categories).parse(get("category")),
          description: get("description"),
          day: z.iso.date().parse(get("day")),
          ...(!id || expense ? { currency: profile!.currency } : {}),
        };
        if (expense)
          await save(
            demo,
            "expenses",
            op,
            key,
            { ...base, payer: payer === "me" ? null : payer },
            calculate().map((x) => ({
              expense_id: key,
              contact_id: x.id === "me" ? null : x.id,
              amount: x.amount,
            })),
          );
        else
          await save(demo, "transactions", op, key, {
            ...base,
            kind: settlement ? settle(balance, n).kind : kind,
            contact_id: settlement ? person : get("contact"),
          });
      }
      done();
    } catch (err) {
      setError(
        err instanceof z.ZodError
          ? err.issues[0].message
          : (err as Error).message,
      );
      setConfirm("");
      setBusy(false);
      pending.current = false;
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        if (profile && !busy) close();
      }}
    >
      <div className="heading">
        <h2>{title}</h2>
        {profile && (
          <Button
            disabled={busy}
            variant="ghost"
            aria-label="Close"
            onClick={close}
          >
            <X />
          </Button>
        )}
      </div>
      <form
        noValidate={confirm.startsWith("Delete")}
        onSubmit={(e) => {
          e.preventDefault();
          if (id && !personal && !confirm) {
            setConfirm("Save changes to this " + type + "?");
            return;
          }
          void submit(e.currentTarget, confirm.startsWith("Delete"));
        }}
      >
        <fieldset disabled={busy} hidden={!!confirm}>
          {personal ? (
            <>
              <label>
                Display name
                <input
                  required
                  name="name"
                  maxLength={80}
                  defaultValue={who?.name}
                />
              </label>
              <label>
                Avatar URL
                <input
                  name="avatar"
                  type="url"
                  placeholder="https://"
                  maxLength={500}
                  defaultValue={who?.avatar ?? ""}
                />
              </label>
              {settings ? (
                <>
                  <label>
                    Currency
                    <select
                      name="currency"
                      disabled={
                        !!(
                          d.transactions.length ||
                          d.expenses.length ||
                          d.friendships?.some((f) => f.accepted)
                        )
                      }
                      defaultValue={profile?.currency ?? "PKR"}
                    >
                      {["PKR", "USD", "GBP", "EUR", "INR", "AED"].map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </label>
                  <small>
                    Currency locks while you have entries or connected friends.
                  </small>
                  <label>
                    Theme
                    <select name="theme" defaultValue={profile?.theme}>
                      <option value="light">Light</option>
                      <option value="dark">Dark</option>
                    </select>
                  </label>
                </>
              ) : (
                <>
                  <label>
                    Phone
                    <input
                      type="tel"
                      name="phone"
                      maxLength={32}
                      defaultValue={contact?.phone ?? ""}
                    />
                  </label>
                  <label>
                    Email
                    <input
                      type="email"
                      name="email"
                      maxLength={254}
                      defaultValue={contact?.email ?? ""}
                    />
                  </label>
                  <label>
                    Notes
                    <textarea
                      name="notes"
                      maxLength={1000}
                      defaultValue={contact?.notes ?? ""}
                    />
                  </label>
                  {id && (
                    <label>
                      <input
                        type="checkbox"
                        name="archived"
                        defaultChecked={contact?.archived}
                      />{" "}
                      Archive contact
                    </label>
                  )}
                </>
              )}
            </>
          ) : (
            <>
              {!expense && !settlement && (
                <>
                  <label>
                    Person
                    <select
                      required
                      name="contact"
                      defaultValue={person ?? entry?.contact_id ?? ""}
                    >
                      <option value="">Choose a contact</option>
                      {people.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                          {d.contacts.find((x) => x.id === c.id)?.linked_user_id
                            ? " · Friend"
                            : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Transaction type
                    <select
                      value={kind}
                      onChange={(e) => setKind(e.target.value as Kind)}
                    >
                      {Object.entries(labels)
                        .filter(([k]) => k !== "share")
                        .map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                    </select>
                  </label>
                </>
              )}
              {settlement && (
                <p>
                  {people.find((c) => c.id === person)?.name} · Outstanding{" "}
                  <strong className={balance > 0 ? "green" : "red"}>
                    {money(Math.abs(balance))}
                  </strong>
                </p>
              )}
              <label>
                {expense ? "Bill total" : "Amount"} ({profile?.currency})
                <input
                  inputMode="decimal"
                  placeholder="0.00"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </label>
              {expense && (
                <>
                  <label>
                    Paid by
                    <select
                      value={payer}
                      onChange={(e) => setPayer(e.target.value)}
                    >
                      <option value="me">You</option>
                      {people
                        .filter((c) => selected.includes(c.id))
                        .map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                            {d.contacts.find((x) => x.id === c.id)
                              ?.linked_user_id
                              ? " · Friend"
                              : ""}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    Split
                    <select
                      value={custom ? "custom" : "equal"}
                      onChange={(e) => setCustom(e.target.value === "custom")}
                    >
                      <option value="equal">Equally</option>
                      <option value="custom">Custom amounts</option>
                    </select>
                  </label>
                  <strong>Participants</strong>
                  {[{ id: "me", name: "You" }, ...people].map((c) => (
                    <div key={c.id} className="heading">
                      <label>
                        <input
                          type="checkbox"
                          disabled={c.id === "me"}
                          checked={selected.includes(c.id)}
                          onChange={(e) => {
                            if (!e.target.checked && payer === c.id)
                              setPayer("me");
                            select(
                              e.target.checked
                                ? [...selected, c.id]
                                : selected.filter((x) => x !== c.id),
                            );
                          }}
                        />{" "}
                        {c.name}
                        {d.contacts.find((x) => x.id === c.id)?.linked_user_id
                          ? " · Friend"
                          : ""}
                      </label>
                      {selected.includes(c.id) &&
                        (custom ? (
                          <input
                            style={{ width: 120 }}
                            aria-label={c.name + " share"}
                            required
                            inputMode="decimal"
                            value={shares[c.id] ?? ""}
                            onChange={(e) =>
                              allocate({ ...shares, [c.id]: e.target.value })
                            }
                          />
                        ) : (
                          <span>
                            {decimal(
                              allocations.find((x) => x.id === c.id)?.amount ??
                                0,
                            )}
                          </span>
                        ))}
                    </div>
                  ))}
                  {allocations
                    .filter((x) => x.change)
                    .map((x) => (
                      <small
                        key={x.id}
                        className={x.change > 0 ? "green" : "red"}
                      >
                        {people.find((c) => c.id === x.id)?.name} ·{" "}
                        {x.change > 0 ? "Owes you" : "You owe"}{" "}
                        {money(Math.abs(x.change))}
                      </small>
                    ))}
                </>
              )}
              {preview && (
                <strong className={previewTone} role="status">
                  {preview}
                </strong>
              )}
              <div className="pair">
                <label>
                  Date
                  <input
                    required
                    type="date"
                    name="day"
                    defaultValue={old?.day ?? today()}
                  />
                </label>
                <label>
                  Category
                  <select
                    name="category"
                    key={kind}
                    defaultValue={
                      old?.category ??
                      (settlement || ["received", "repaid"].includes(kind)
                        ? "Repayment"
                        : expense
                          ? "Food and drinks"
                          : ["lent", "borrowed"].includes(kind)
                            ? "Loan"
                            : "Other")
                    }
                  >
                    {categories.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                Description
                {people.some((c) => c.linked_user_id) && (
                  <small>
                    Friends see their ledger entry, including its amount,
                    category, date and description.
                  </small>
                )}
                <input
                  name="description"
                  maxLength={500}
                  defaultValue={old?.description}
                />
              </label>
            </>
          )}
        </fieldset>
        {error && <p role="alert">{error}</p>}
        {confirm ? (
          <>
            <p>
              {confirm} {expense && "This affects all related ledger entries."}
            </p>
            <Button
              disabled={busy}
              variant={confirm.startsWith("Delete") ? "destructive" : "default"}
            >
              Confirm
            </Button>
            <Button
              disabled={busy}
              type="button"
              variant="outline"
              onClick={() => setConfirm("")}
            >
              Cancel
            </Button>
          </>
        ) : (
          <>
            <Button disabled={busy}>
              {busy
                ? "Saving…"
                : settlement
                  ? "Confirm repayment"
                  : settings && !profile
                    ? "Start using Hisab"
                    : "Save " + type}
            </Button>
            {id && !personal && (
              <Button
                type="button"
                variant="ghost"
                disabled={busy}
                onClick={() => setConfirm("Delete this " + type + "?")}
              >
                Delete {type}
              </Button>
            )}
          </>
        )}
      </form>
    </dialog>
  );
}
