import { useEffect, useState } from "react";
import { draftsFor, removeDraft, type Draft } from "../lib/drafts";
import { db, type Data } from "../lib/data";
import { labels } from "../lib/ledger";
import { Button } from "./ui/button";

export function Drafts({
  data,
  online,
  refresh,
  money,
}: {
  data: Data;
  online: boolean;
  refresh: () => Promise<void>;
  money: (amount: number) => string;
}) {
  const owner = data.profile?.owner_id;
  const [items, set] = useState<Draft[]>([]);
  const [busy, lock] = useState(false);
  const [error, fail] = useState("");
  useEffect(() => {
    function reload() {
      try {
        set(owner ? draftsFor(owner) : []);
      } catch {
        set([]);
      }
    }
    reload();
    window.addEventListener("storage", reload);
    window.addEventListener("hisab-draft", reload);
    return () => {
      window.removeEventListener("storage", reload);
      window.removeEventListener("hisab-draft", reload);
    };
  }, [owner]);
  async function finish(d: Draft, post: boolean) {
    if (busy || d.owner !== owner) return;
    if (!post && !window.confirm("Discard this saved draft?")) return;
    lock(true);
    fail("");
    try {
      if (post) {
        if (!db || !navigator.onLine) throw Error("Reconnect to post.");
        const { data: auth } = await db.auth.getUser();
        if (auth.user?.id !== owner) throw Error("Sign in again to post.");
        const { owner: ownerId, ...row } = d;
        // The stable primary key prevents duplicate posting across tabs and retries.
        const { error } = await db.from("transactions").insert(row);
        if (error && error.code !== "23505") throw Error(error.message);
        if (error) {
          const { data: existing } = await db
            .from("transactions")
            .select("*")
            .eq("id", d.id)
            .eq("owner_id", ownerId)
            .single();
          if (
            !existing ||
            !Object.entries(row).every(([k, v]) => existing[k] === v)
          )
            throw Error("Check this entry in Activity before retrying.");
        }
      }
      removeDraft(d);
      set((items) => items.filter((item) => item.id !== d.id));
      if (post) await refresh();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      lock(false);
    }
  }
  if (!items.length && !error) return null;
  return (
    <section className="panel draft-panel" aria-label="Saved drafts">
      <h2>Saved drafts</h2>
      <p>
        Only on this device. Balances update when you post. Signing out clears
        drafts.
      </p>
      {items
        .filter((d) => d.owner === owner)
        .map((d) => {
          const person = data.contacts.find(
            (c) => c.id === d.contact_id && !c.archived,
          );
          const valid = person && data.profile?.currency === d.currency;
          return (
            <article key={d.id}>
              <strong>
                {person?.name ?? "Contact unavailable"} ·{" "}
                {valid
                  ? money(d.amount)
                  : d.currency + " " + (d.amount / 100).toFixed(2)}
              </strong>
              <p>
                {labels[d.kind]} · {d.day} · {d.category}
              </p>
              {d.description && <p>{d.description}</p>}
              {person?.linked_user_id && (
                <small>Posting will also update your friend’s ledger.</small>
              )}
              <div>
                <Button
                  disabled={!valid || busy || !online}
                  onClick={() => finish(d, true)}
                >
                  Post entry
                </Button>
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={() => finish(d, false)}
                >
                  Discard
                </Button>
              </div>
            </article>
          );
        })}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
