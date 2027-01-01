import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import Link from "next/link";
import { decimal, minor, settle, ledger, labels } from "../lib/ledger";
import {
  type Data,
  type Contact,
  type Notice,
  sendLedgerAction,
  markRead,
} from "../lib/data";
import { Button } from "./ui/button";
type Sides = { youOwe: number; theyOwe: number };
type Money = (amount: number) => string;
function Breakdown({ s, money }: { s: Sides; money: Money }) {
  const offset = Math.min(s.youOwe, s.theyOwe),
    net = s.theyOwe - s.youOwe;
  return (
    <div className="breakdown">
      <div>
        You owed <b className="red">{money(s.youOwe)}</b>
      </div>
      <div>
        They owed <b className="green">{money(s.theyOwe)}</b>
      </div>
      {offset > 0 && (
        <div>
          Offset each way <b>{money(offset)}</b>
        </div>
      )}
      <div>
        {net > 0 ? "Due to you" : net < 0 ? "Due from you" : "Settled"}
        <strong>{money(Math.abs(net))}</strong>
      </div>
    </div>
  );
}
export function Settlement({
  person,
  sides,
  request,
  requested,
  demo,
  money,
  close,
  done,
}: {
  person: Contact;
  sides: Sides;
  request: boolean;
  requested?: number;
  demo: boolean;
  money: Money;
  close: () => void;
  done: (message: string) => void;
}) {
  const net = sides.theyOwe - sides.youOwe,
    paying = net < 0;
  const [initial] = useState(net),
    [id] = useState(() => crypto.randomUUID());
  const [amount, setAmount] = useState(
      decimal(Math.min(requested ?? Math.abs(net), Math.abs(net))),
    ),
    [note, write] = useState(""),
    [bank, setBank] = useState(""),
    [error, fail] = useState(""),
    [busy, lock] = useState(false);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  let remaining: number | undefined;
  try {
    remaining = settle(net, minor(amount)).after;
  } catch {}
  const connected = !!person.linked_user_id || demo;
  const title = request
    ? "Request money"
    : paying
      ? "Record payment"
      : "Record money received";
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="heading">
        <h2>{title}</h2>
        <Button
          disabled={busy}
          variant="ghost"
          aria-label="Close"
          onClick={close}
        >
          <X />
        </Button>
      </div>
      <p>
        {person.name} ·{" "}
        {demo ? "Demo only" : connected ? "Shared ledger" : "Private ledger"}
      </p>
      <Breakdown s={sides} money={money} />
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || remaining === undefined || initial !== net) return;
          lock(true);
          try {
            const now = new Date();
            await sendLedgerAction(demo, {
              action_id: id,
              person: person.id,
              operation: request ? "request" : paying ? "repaid" : "received",
              value_minor: minor(amount),
              expected_net: initial,
              note: note.trim(),
              bank_name: bank.trim(),
              entry_day: new Date(+now - now.getTimezoneOffset() * 60000)
                .toISOString()
                .slice(0, 10),
            });
            done(
              demo
                ? "Saved in demo"
                : request
                  ? "Request sent"
                  : connected
                    ? "Payment recorded and friend notified"
                    : "Repayment recorded",
            );
          } catch (err) {
            fail((err as Error).message);
            lock(false);
          }
        }}
      >
        <label>
          {request
            ? "Request amount"
            : paying
              ? "Amount sent"
              : "Amount received"}
          <input
            required
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </label>
        {request ? (
          <div className="chips">
            {["Urgent", "I need it today", "Custom"].map((text) => (
              <button
                key={text}
                type="button"
                aria-pressed={note === text}
                onClick={() => write(text === "Custom" ? "" : text)}
              >
                {text}
              </button>
            ))}
          </div>
        ) : (
          paying && (
            <label>
              Destination bank or payment method
              <input
                required
                maxLength={80}
                value={bank}
                onChange={(e) => setBank(e.target.value)}
                placeholder="Bank name, wallet or cash"
              />
            </label>
          )
        )}
        <label>
          Message (optional)
          <textarea
            maxLength={350}
            value={note}
            onChange={(e) => write(e.target.value)}
            placeholder={
              request
                ? "Let them know when you need it"
                : "Add a note about this payment"
            }
          />
        </label>
        {initial !== net ? (
          <p role="alert">
            The balance changed. Close and reopen to review it.
          </p>
        ) : remaining === undefined ? (
          <p role="alert">Enter an amount up to {money(Math.abs(net))}.</p>
        ) : request ? (
          <small>
            Requests leave the balance unchanged until a payment is recorded.
          </small>
        ) : (
          <>
            <strong role="status">
              {remaining
                ? "Remaining balance · " + money(Math.abs(remaining))
                : "Fully settled"}
            </strong>
            <small>
              Only record money {paying ? "already sent" : "already received"}.
              Hisab does not move funds.
              {connected && !demo
                ? " Your friend will receive the breakdown."
                : ""}
            </small>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <Button
          disabled={
            busy ||
            remaining === undefined ||
            net !== initial ||
            (paying && !bank.trim())
          }
        >
          {busy
            ? "Saving…"
            : request
              ? "Send request"
              : paying
                ? "Confirm money sent"
                : "Confirm repayment"}
        </Button>
      </form>
    </dialog>
  );
}

export function Inbox({
  d,
  refresh,
  demo,
  pay,
}: {
  d: Data;
  refresh: () => Promise<void>;
  demo: boolean;
  pay: (person: string, amount: number) => void;
}) {
  const [detail, show] = useState<Notice>(),
    [error, fail] = useState("");
  const items = [...(d.notifications ?? [])].sort((a, b) =>
    b.created_at.localeCompare(a.created_at),
  );
  const base = demo ? "/demo/" : "/";
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (detail) ref.current?.showModal();
  }, [detail]);
  async function seen(ids: string[]) {
    try {
      await markRead(demo, ids);
      await refresh();
    } catch (err) {
      fail((err as Error).message);
    }
  }
  const info = detail?.details;
  const money = (n: number) =>
    ((detail?.currency ?? d.profile?.currency) === "PKR"
      ? "Rs. "
      : detail?.currency + " ") +
    decimal(n)
      .replace(/\.00$/, "")
      .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const person = d.contacts.find((c) => c.id === detail?.contact_id);
  const live = person
    ? (ledger(d.transactions).balances.get(person.id) ?? 0)
    : 0;
  return (
    <section className="panel social">
      <div className="heading">
        <h2>Inbox</h2>
        {items.some((n) => !n.seen) && (
          <Button
            variant="ghost"
            onClick={() => seen(items.filter((n) => !n.seen).map((n) => n.id))}
          >
            Mark all read
          </Button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {!items.length && (
        <div className="empty">
          Requests, payments and shared updates will appear here.
        </div>
      )}
      {items.map((n) => (
        <button
          key={n.id}
          className="row"
          onClick={() => {
            show(n);
            if (!n.seen) void seen([n.id]);
          }}
        >
          <div className="grow">
            {!n.seen && <span className="unread-dot">● </span>}
            {n.details?.sent
              ? n.event + " · " + n.actor_name
              : n.actor_name + " " + n.event}
            <small>
              {n.details?.note || n.kind
                ? (n.details?.note || (n.kind ? labels[n.kind] : "")) + " · "
                : ""}
              {new Date(n.created_at).toLocaleString()}
            </small>
          </div>
          {n.amount !== null && (
            <strong
              className={
                n.details?.type === "request"
                  ? n.details.sent
                    ? "green"
                    : "red"
                  : (n.delta ?? 0) > 0
                    ? "green"
                    : "red"
              }
            >
              {n.currency} {decimal(n.amount)}
            </strong>
          )}
        </button>
      ))}
      {detail && (
        <dialog
          ref={ref}
          aria-label="Notification details"
          onCancel={() => show(undefined)}
        >
          <div className="heading">
            <h2>{detail.actor_name}</h2>
            <Button
              variant="ghost"
              aria-label="Close"
              onClick={() => show(undefined)}
            >
              <X />
            </Button>
          </div>
          <p>
            {detail.event} · {new Date(detail.created_at).toLocaleString()}
          </p>
          {info && (
            <Breakdown
              s={{ youOwe: info.you_owe, theyOwe: info.they_owe }}
              money={money}
            />
          )}
          {detail.amount !== null && (
            <h2>
              {info?.type === "request"
                ? "Requested"
                : info?.type === "payment"
                  ? "Payment"
                  : detail.kind
                    ? labels[detail.kind]
                    : "Amount"}{" "}
              · {money(detail.amount)}
            </h2>
          )}
          {info && (
            <>
              {info.bank && <p>Destination · {info.bank}</p>}
              {info.note && <p>“{info.note}”</p>}
              {detail.kind === "received" && (
                <p>
                  Check your bank or wallet for this payment. It’s already in
                  your ledger. Don’t enter it twice.
                </p>
              )}
              {info.type === "payment" && (
                <p>
                  {info.remaining === 0
                    ? "Fully settled at the time"
                    : (info.remaining < 0
                        ? "You still owed "
                        : "They still owed ") + money(Math.abs(info.remaining))}
                </p>
              )}
            </>
          )}
          {person && (
            <p>
              Current balance ·{" "}
              {live === 0
                ? "Settled"
                : (live > 0 ? "They owe " : "You owe ") + money(Math.abs(live))}
            </p>
          )}
          <div className="actions notice-actions">
            {info?.type === "request" &&
              !info.sent &&
              person &&
              live < 0 &&
              (person.linked_user_id || demo) && (
                <Button
                  onClick={() => {
                    show(undefined);
                    pay(person.id, detail.amount ?? Math.abs(live));
                  }}
                >
                  Record full or partial payment
                </Button>
              )}
            <Link
              href={person ? base + "people/" + person.id : base + "people"}
            >
              {person ? "View ledger" : "View people"}
            </Link>
          </div>
        </dialog>
      )}
    </section>
  );
}
