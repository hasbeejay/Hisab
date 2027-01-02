"use client";
import Link from "../screen-link";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  Car,
  Ellipsis,
  HandCoins,
  Plane,
  Popcorn,
  ReceiptText,
  ShoppingBag,
  Utensils,
} from "lucide-react";
import { Avatar } from "../avatar";
import { Swipe } from "../swipe";
import { categories, labels, signed, type Entry } from "../../lib/ledger";
import type { Contact } from "../../lib/data";

type Money = (value: number) => string;
type Sign = (value: number) => string;

export function Timeline({
  home,
  contact,
  base,
  archived,
  transactions,
  allEntries,
  byId,
  running,
  hidden,
  busy,
  money,
  sign,
  status,
  date,
  onToggleArchive,
  onOpenEntry,
  onAction,
}: {
  home: boolean;
  contact?: Contact;
  base: string;
  archived: boolean;
  transactions: Entry[];
  allEntries: Entry[];
  byId: Map<string, Contact>;
  running: Map<string, number>;
  hidden: boolean;
  busy: boolean;
  money: Money;
  sign: Sign;
  status: (value: number) => string;
  date: (value: string) => string;
  onToggleArchive: () => void;
  onOpenEntry: (entry: Entry) => void;
  onAction: (entry: Entry, remove: boolean) => void;
}) {
  return (
    <section className="panel">
      <div className="heading">
        <h2>{home ? "Recent transactions" : "Transactions"}</h2>
        {home ? (
          <Link href={base + "transactions"}>
            View all <ArrowRight />
          </Link>
        ) : (
          <button
            className="archive-toggle"
            aria-pressed={archived}
            onClick={onToggleArchive}
          >
            {archived ? "Show active" : "Archive"} (
            {allEntries.filter((e) => !!e.archived !== archived).length})
          </button>
        )}
      </div>
      {!transactions.length && (
        <div className="empty">
          {allEntries.length
            ? "No matching transactions."
            : "Your transactions will appear here."}
        </div>
      )}
      {transactions.slice(0, home ? 5 : undefined).map((e) => {
        const Icon =
          [
            Utensils,
            Car,
            ShoppingBag,
            Plane,
            Popcorn,
            HandCoins,
            Banknote,
            Ellipsis,
          ][categories.indexOf(e.category)] ?? ReceiptText;
        const v = signed(e),
          friend = byId.get(e.contact_id);
        return (
          <Swipe
            key={e.id}
            archived={archived}
            disabled={busy}
            deletable={!e.origin}
            onAction={(remove) => onAction(e, remove)}
          >
            {!contact && friend && (
              <Link
                aria-label={"Open " + friend.name + "’s ledger"}
                href={base + "people/" + friend.id}
              >
                <Avatar user={friend} />
              </Link>
            )}
            <button
              className="entry-detail"
              disabled={!!e.origin || archived}
              onClick={() => onOpenEntry(e)}
            >
              {(contact || !friend) && (
                <i
                  className={
                    contact ? "category " + (v > 0 ? "up" : "down") : "category"
                  }
                >
                  {contact ? (
                    v > 0 ? (
                      <ArrowUpRight size={20} />
                    ) : (
                      <ArrowDownLeft size={20} />
                    )
                  ) : (
                    <Icon size={19} />
                  )}
                </i>
              )}
              <div className="grow">
                {e.description || labels[e.kind]}
                {e.bank && <small>Via {e.bank}</small>}
                <small>
                  {!contact && byId.get(e.contact_id)?.name + " · "}
                  {e.kind === "share"
                    ? v > 0
                      ? "Shared bill · You paid"
                      : "Shared bill · They paid"
                    : e.kind === "lent"
                      ? "You sent"
                      : e.kind === "borrowed"
                        ? "You received"
                        : labels[e.kind]}
                  {e.origin
                    ? " · From friend"
                    : byId.get(e.contact_id)?.linked_user_id
                      ? " · Shared"
                      : ""}
                  <span className="mobile-date"> · {date(e.day)}</span>
                </small>
              </div>
              <small className="date">{date(e.day)}</small>
              <div className="right">
                <strong className={sign(v)}>
                  {hidden ? "••••" : money(v)}
                </strong>
                {contact && (
                  <small className={sign(running.get(e.id)!)}>
                    {status(running.get(e.id)!)} {""}
                    {hidden ? "••••" : money(running.get(e.id)!)}
                  </small>
                )}
              </div>
            </button>
          </Swipe>
        );
      })}
    </section>
  );
}
