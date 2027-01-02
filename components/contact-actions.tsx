import { useState } from "react";
import {
  Download,
  Archive,
  ArchiveRestore,
  Trash2,
  UserRoundMinus,
} from "lucide-react";
import { db, requireOnline, save, type Data, type Contact } from "../lib/data";
import { draftsFor } from "../lib/drafts";
import { Button } from "./ui/button";
import { openScreen } from "./screen-link";

export function ContactActions({
  person,
  data,
  refresh,
}: {
  person: Contact;
  data: Data;
  refresh: () => Promise<void>;
}) {
  const [busy, lock] = useState(false);
  const [error, fail] = useState("");
  const linked = !!person.linked_user_id;
  const history =
    data.transactions.some((t) => t.contact_id === person.id) ||
    data.expenses.some((b) => b.payer === person.id) ||
    data.expense_participants.some((p) => p.contact_id === person.id);
  async function change(
    action: "delete" | "archive" | "restore" | "disconnect",
  ) {
    if (busy) return;
    fail("");
    try {
      requireOnline();
      const owner = data.profile?.owner_id;
      if (
        action === "delete" &&
        owner &&
        draftsFor(owner).some((d) => d.contact_id === person.id)
      )
        throw Error(
          "Post or discard this contact’s saved drafts before deleting.",
        );
      const prompts = {
        delete:
          "Permanently delete " +
          person.name +
          " from your contacts? This cannot be undone.",
        disconnect:
          "Disconnect from " +
          person.name +
          "? Both ledgers will be archived. You each keep your history and future changes stay private.",
        archive:
          "Archive " +
          person.name +
          "? Their history and balance stay in your ledger. Restore them from People → Archived.",
        restore: "",
      };
      if (prompts[action] && !window.confirm(prompts[action])) return;
      lock(true);
      if (action === "disconnect") {
        const friend = data.friendships?.find(
          (f) =>
            f.accepted &&
            (f.sender === person.linked_user_id ||
              f.recipient === person.linked_user_id),
        );
        if (!friend)
          throw Error("Connection unavailable. Refresh and try again.");
        const result = await db!.rpc("friend_action", {
          operation: "remove",
          target: friend.id,
        });
        if (result.error) throw Error(result.error.message);
      } else if (action === "delete")
        await save("contacts", "delete", person.id, {});
      else
        await save("contacts", "update", person.id, {
          archived: action === "archive",
        });
      await refresh();
      if (action !== "restore") openScreen("/people");
    } catch (err) {
      fail((err as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <section className="panel contact-actions" aria-label="Contact options">
      <Button
        variant="outline"
        className="statement-download"
        disabled={busy}
        onClick={async () => {
          if (busy) return;
          lock(true);
          fail("");
          try {
            const { downloadStatement } = await import("../lib/statement");
            downloadStatement(data, person);
          } catch {
            fail("Couldn’t generate the PDF. Reconnect and try again.");
          } finally {
            lock(false);
          }
        }}
      >
        <Download size={18} />
        Download Hisab PDF
      </Button>
      {linked ? (
        <Button
          variant="ghost"
          disabled={busy}
          onClick={() => change("disconnect")}
        >
          <UserRoundMinus size={18} />
          Disconnect friend
        </Button>
      ) : (
        <>
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => change(person.archived ? "restore" : "archive")}
          >
            {person.archived ? (
              <ArchiveRestore size={18} />
            ) : (
              <Archive size={18} />
            )}
            {person.archived ? "Restore contact" : "Archive contact"}
          </Button>
          {!history && (
            <Button
              className="delete-person"
              variant="ghost"
              disabled={busy}
              onClick={() => change("delete")}
            >
              <Trash2 size={18} />
              Delete contact
            </Button>
          )}
        </>
      )}
      <small>
        {linked
          ? "Disconnecting stops sync and archives both ledgers."
          : history
            ? "This contact has ledger history. Archiving keeps entries and balances intact."
            : "Only empty private contacts can be permanently deleted."}
      </small>
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
