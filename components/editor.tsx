import { useEffect, useRef, useState } from "react";
import { keepDraft } from "../lib/drafts";
import { PhotoPicker } from "./photo";
import { X, Check, ReceiptText } from "lucide-react";
import { z } from "zod";
import { Button } from "./ui/button";
import { type Data, save, updateLogin } from "../lib/data";
import {
  categories,
  decimal,
  labels,
  minor,
  split,
  type Kind,
} from "../lib/ledger";
export type Mode = {
  type:
    "profile" | "contact" | "transaction" | "expense" | "settle" | "request";
  id?: string;
  requested?: number;
  person?: string;
};
const nameSchema = z.string().trim().min(1, "Name is required").max(80);
function today() {
  const now = new Date();
  return new Date(+now - now.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
}
export function Editor({
  mode,
  d,
  close,
  done,
  money,
}: {
  mode: Mode;
  d: Data;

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
  const [showPassword, reveal] = useState(false);
  const [changingPassword, changePassword] = useState(false);
  const [key] = useState(() => id ?? crypto.randomUUID()),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [confirm, setConfirm] = useState(""),
    [kind, setKind] = useState<Kind>(entry?.kind ?? "lent");
  const [photo, setPhoto] = useState<string | null>(contact?.avatar ?? null),
    [lookup, find] = useState("");
  const expense = type === "expense",
    settings = type === "profile",
    personal = settings || type === "contact",
    who = settings ? profile : contact;
  const [amount, setAmount] = useState(old ? decimal(old.amount) : ""),
    [payer, setPayer] = useState(bill?.payer ?? "me"),
    [custom, setCustom] = useState(!!bill);
  const previous = d.expense_participants.filter((p) => p.expense_id === id);
  const [selected, select] = useState([
      "me",
      ...(expense && !id && person ? [person] : []),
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
  let preview = "",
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
  } catch (err) {
    preview = (err as Error).message;
  }
  const draft =
    !id && type === "transaction" && (d.offline || !navigator.onLine);
  const title = expense
    ? id
      ? "Edit shared bill"
      : "Split a bill"
    : settings
      ? profile
        ? "Edit profile"
        : "Welcome to YaraPay"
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
        await save(expense ? "expenses" : "transactions", op, key, {});
      else if (personal) {
        const common = {
          name: nameSchema.parse(get("name")),
        };
        if (settings) {
          if (
            profile &&
            fd.get("password") &&
            fd.get("password") !== fd.get("repeat")
          )
            throw Error("The passwords don’t match. Please try again.");
          if (profile)
            await updateLogin(
              get("username"),
              String(fd.get("password") ?? ""),
              d.username,
            );
          await save("profiles", profile ? "update" : "insert", key, {
            ...common,
            ...(!profile ? { theme: "light" } : {}),
            currency: get("currency") || profile?.currency,
          });
        } else
          await save("contacts", op, key, {
            ...common,
            avatar: photo,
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
        if (draft) {
          keepDraft({
            ...base,
            id: key,
            owner: profile!.owner_id,
            kind,
            contact_id: get("contact"),
          });
          window.dispatchEvent(new Event("hisab-draft"));
        } else if (expense)
          await save(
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
          await save("transactions", op, key, {
            ...base,
            kind,
            contact_id: get("contact"),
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
      className={expense ? "bill-editor" : undefined}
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
          {type === "contact" && !id && (
            <small>
              This ledger stays private. For someone who uses YaraPay, scan
              their QR in People instead.
            </small>
          )}
          {personal ? (
            <>
              <label>
                Name
                <input
                  required
                  name="name"
                  maxLength={80}
                  defaultValue={who?.name}
                />
              </label>
              {settings ? (
                <>
                  {profile && (
                    <>
                      <label>
                        Username
                        <input
                          required={!!d.username}
                          name="username"
                          defaultValue={d.username ?? ""}
                          placeholder={
                            d.username
                              ? undefined
                              : "Leave blank to keep email login"
                          }
                          autoCapitalize="none"
                          autoComplete="username"
                          spellCheck={false}
                          maxLength={30}
                          title="Use 3–30 letters, numbers or underscores. Start with a letter or number."
                          pattern="[a-zA-Z0-9][a-zA-Z0-9_]{2,29}"
                        />
                      </label>
                      <small>
                        Use 3–30 letters, numbers or underscores. Start with a
                        letter or number.
                      </small>
                      <label>
                        New password
                        <input
                          type={showPassword ? "text" : "password"}
                          name="password"
                          minLength={8}
                          placeholder="Leave blank to keep current"
                          autoComplete="new-password"
                          onChange={(e) => changePassword(!!e.target.value)}
                        />
                      </label>
                      {changingPassword && (
                        <>
                          <label>
                            Confirm new password
                            <input
                              name="repeat"
                              required
                              type={showPassword ? "text" : "password"}
                              autoComplete="new-password"
                            />
                          </label>
                          <button
                            type="button"
                            className="reveal-password"
                            aria-pressed={showPassword}
                            onClick={() => reveal(!showPassword)}
                          >
                            {showPassword ? "Hide passwords" : "Show passwords"}
                          </button>
                        </>
                      )}
                    </>
                  )}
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
                </>
              ) : (
                <>
                  <PhotoPicker onPhoto={async (data) => setPhoto(data)} />
                  {photo && <small>Photo selected</small>}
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
              {!expense && (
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
              <label className={expense ? "bill-total" : undefined}>
                {expense && <ReceiptText size={20} />}{" "}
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
                  <div className="bill-controls">
                    <label>
                      Paid by
                      <select
                        value={payer}
                        onChange={(e) => {
                          const next = e.target.value;
                          setPayer(next);
                          if (!selected.includes(next))
                            select([...selected, next]);
                        }}
                      >
                        <option value="me">You</option>
                        {people.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div>
                      <b>Split method</b>
                      <div className="segments">
                        <button
                          type="button"
                          aria-pressed={!custom}
                          onClick={() => setCustom(false)}
                        >
                          Equal
                        </button>
                        <button
                          type="button"
                          aria-pressed={custom}
                          onClick={() => {
                            if (!custom && allocations.length)
                              allocate(
                                Object.fromEntries(
                                  allocations.map((a) => [
                                    a.id,
                                    decimal(a.amount),
                                  ]),
                                ),
                              );
                            setCustom(true);
                          }}
                        >
                          Custom
                        </button>
                      </div>
                    </div>
                  </div>
                  <div className="heading">
                    <strong>Participants · {selected.length}</strong>
                    <button
                      className="select-all"
                      type="button"
                      onClick={() => {
                        if (selected.length === people.length + 1) {
                          select(["me"]);
                          setPayer("me");
                        } else select(["me", ...people.map((c) => c.id)]);
                      }}
                    >
                      {selected.length === people.length + 1
                        ? "Clear"
                        : "Select all"}
                    </button>
                  </div>
                  {people.length > 5 && (
                    <input
                      placeholder="Find a person"
                      aria-label="Find a person"
                      value={lookup}
                      onChange={(e) => find(e.target.value)}
                    />
                  )}
                  <div className="participant-list">
                    {[{ id: "me", name: "You" }, ...people]
                      .filter(
                        (c) =>
                          selected.includes(c.id) ||
                          c.name
                            .toLowerCase()
                            .includes(lookup.trim().toLowerCase()),
                      )
                      .map((c) => {
                        const checked = selected.includes(c.id),
                          part = allocations.find((a) => a.id === c.id);
                        return (
                          <div className="participant" key={c.id}>
                            <button
                              type="button"
                              disabled={c.id === "me"}
                              aria-pressed={checked}
                              onClick={() => {
                                if (checked && payer === c.id) setPayer("me");
                                select(
                                  checked
                                    ? selected.filter((x) => x !== c.id)
                                    : [...selected, c.id],
                                );
                              }}
                            >
                              <i>{checked ? <Check size={17} /> : c.name[0]}</i>
                              <span>
                                {c.name}
                                {payer === c.id && <small>Paid the bill</small>}
                              </span>
                            </button>
                            {checked &&
                              (custom ? (
                                <input
                                  required
                                  aria-label={c.name + " share"}
                                  inputMode="decimal"
                                  placeholder="0.00"
                                  value={shares[c.id] ?? ""}
                                  onChange={(e) =>
                                    allocate({
                                      ...shares,
                                      [c.id]: e.target.value,
                                    })
                                  }
                                />
                              ) : (
                                <b>{part ? money(part.amount) : "—"}</b>
                              ))}
                          </div>
                        );
                      })}
                  </div>
                  {preview && <small role="status">{preview}</small>}
                  {!!allocations.length && (
                    <div className="breakdown">
                      {allocations
                        .filter((a) => a.change !== 0)
                        .map((a) => (
                          <div key={a.id}>
                            {people.find((c) => c.id === a.id)?.name}
                            <b className={a.change > 0 ? "green" : "red"}>
                              {a.change > 0 ? "Owes you" : "You owe"}{" "}
                              {money(Math.abs(a.change))}
                            </b>
                          </div>
                        ))}
                      <div>
                        Your share
                        <b>
                          {money(
                            allocations.find((a) => a.id === "me")?.amount ?? 0,
                          )}
                        </b>
                      </div>
                    </div>
                  )}
                </>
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
                      (["received", "repaid"].includes(kind)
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
            <Button
              className={expense ? "save-bill" : undefined}
              disabled={busy || (expense && !allocations.length)}
            >
              {busy
                ? "Saving…"
                : expense
                  ? id
                    ? "Save changes"
                    : "Save split"
                  : settings && !profile
                    ? "Start using YaraPay"
                    : draft
                      ? "Save offline draft"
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
