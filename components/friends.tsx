import Link from "next/link";
import { useState } from "react";
import { Copy, UserRoundPlus } from "lucide-react";
import { db, type Data } from "../lib/data";
import { labels, decimal } from "../lib/ledger";
import { Button } from "./ui/button";

export function Friends({ d }: { d: Data }) {
  const [busy, lock] = useState(false),
    [message, set] = useState("");
  const profile = d.profile!,
    code = profile.friend_code!;
  async function act(operation: string, target: string) {
    if (busy) return;
    lock(true);
    set("");
    try {
      const { error } = await db!.rpc("friend_action", { operation, target });
      if (error) throw Error(error.message);
      location.reload();
    } catch (e) {
      set((e as Error).message);
      lock(false);
    }
  }
  return (
    <section className="panel social">
      <h2>Friends</h2>
      <p>
        Share your code with a friend or paste theirs below. Once accepted, you
        both get a new shared ledger. Existing contacts stay private.
      </p>
      <div className="heading">
        <code>{code}</code>
        <Button
          variant="ghost"
          aria-label="Copy friend code"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(code);
              set("Friend code copied");
            } catch {
              set("Select and copy your code manually.");
            }
          }}
        >
          <Copy />
        </Button>
      </div>
      <form
        className="actions"
        onSubmit={(e) => {
          e.preventDefault();
          const target = String(
            new FormData(e.currentTarget).get("code"),
          ).trim();
          if (!/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(target)) {
            set("Paste a valid friend code.");
            return;
          }
          void act("request", target);
        }}
      >
        <input
          required
          aria-label="Friend code"
          name="code"
          placeholder="Paste friend code"
          autoComplete="off"
        />
        <Button disabled={busy}>
          <UserRoundPlus />
          Send request
        </Button>
      </form>
      <div role="status">{message}</div>
      {d.friendships?.map((f) => {
        const incoming = f.recipient === profile.owner_id,
          peer = incoming ? f.sender : f.recipient;
        const c = d.contacts.find((c) => c.linked_user_id === peer);
        const name = incoming ? f.sender_name : f.recipient_name;
        return (
          <div className="row" key={f.id}>
            <div className="grow">
              {c ? <Link href={"/people/" + c.id}>{c.name}</Link> : name}
              <small>
                {f.accepted
                  ? "Connected"
                  : incoming
                    ? "Wants to connect"
                    : "Request sent"}
              </small>
            </div>
            {incoming && !f.accepted && (
              <Button disabled={busy} onClick={() => act("accept", f.id)}>
                Accept
              </Button>
            )}
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => {
                if (
                  !f.accepted ||
                  confirm(
                    "Disconnect and archive both ledgers? Each account keeps its history. Future changes stay private.",
                  )
                )
                  void act("remove", f.id);
              }}
            >
              {f.accepted ? "Disconnect" : incoming ? "Decline" : "Cancel"}
            </Button>
          </div>
        );
      })}
    </section>
  );
}

export function Inbox({ d }: { d: Data }) {
  const [error, set] = useState("");
  const items = [...(d.notifications ?? [])].sort((a, b) =>
    b.created_at.localeCompare(a.created_at),
  );
  return (
    <section className="panel social">
      <div className="heading">
        <h2>Inbox</h2>
        {items.some((n) => !n.seen) && (
          <Button
            variant="ghost"
            onClick={async () => {
              const { error } = await db!
                .from("notifications")
                .update({ seen: true })
                .eq("seen", false)
                .lte("created_at", items[0].created_at);
              if (error) set(error.message);
              else location.reload();
            }}
          >
            Mark all read
          </Button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {!items.length && (
        <p>Friend requests and shared ledger updates will appear here.</p>
      )}
      {items.map((n) => (
        <Link
          key={n.id}
          className="row"
          href={n.contact_id ? "/people/" + n.contact_id : "/people"}
        >
          <div className="grow">
            {!n.seen && <span className="green">● </span>}
            {n.actor_name} {n.event}
            {n.kind && <> · {labels[n.kind]}</>}
            <small>{new Date(n.created_at).toLocaleString()}</small>
          </div>
          {n.amount !== null && (
            <strong className={(n.delta ?? 0) > 0 ? "green" : "red"}>
              {n.currency} {decimal(n.amount)}
              <small>
                {n.event === "removed"
                  ? "Removed"
                  : (n.delta ?? 0) > 0
                    ? "Adds to balance"
                    : "Subtracts from balance"}
              </small>
            </strong>
          )}
        </Link>
      ))}
    </section>
  );
}
