import Link from "./screen-link";
import { useState } from "react";
import { Copy, UserRoundPlus } from "lucide-react";
import { db, type Data } from "../lib/data";

import { Button } from "./ui/button";

export function Friends({
  d,
  refresh,
  scanned,
}: {
  d: Data;
  refresh: () => Promise<void>;
  scanned: string;
}) {
  const [busy, lock] = useState(false),
    [message, set] = useState("");
  const profile = d.profile!,
    code = d.username ? d.username + "@yarapay" : profile.friend_code!;
  async function act(operation: string, target: string) {
    if (busy) return;
    lock(true);
    set("");
    try {
      const { error } =
        operation === "request" && target.endsWith("@yarapay")
          ? await db!.rpc("request_by_handle", { handle: target })
          : await db!.rpc("friend_action", { operation, target });
      if (error) throw Error(error.message);
      await refresh();
      lock(false);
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
          const target = String(new FormData(e.currentTarget).get("code"))
            .trim()
            .toLowerCase();
          if (
            !/^[a-z0-9][a-z0-9_]{2,29}@yarapay$/.test(target) &&
            !/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(target)
          ) {
            set("Enter a YaraPay ID or friend code.");
            return;
          }
          void act("request", target);
        }}
      >
        <input
          required
          aria-label="Friend code"
          key={scanned}
          defaultValue={scanned}
          name="code"
          placeholder="friend@yarapay"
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
