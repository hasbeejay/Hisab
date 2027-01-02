"use client";
import Link from "../screen-link";
import { ArrowRight, ChevronRight } from "lucide-react";
import { Avatar } from "../avatar";
import type { Contact } from "../../lib/data";

type Money = (value: number) => string;
type Sign = (value: number) => string;

export function Directory({
  home,
  people,
  filter,
  list,
  totalContacts,
  base,
  hidden,
  balance,
  money,
  sign,
  status,
}: {
  home: boolean;
  people: boolean;
  filter: string;
  list: Contact[];
  totalContacts: number;
  base: string;
  hidden: boolean;
  balance: (contact: Contact) => number;
  money: Money;
  sign: Sign;
  status: (value: number) => string;
}) {
  return (
    <section className="panel">
      <div className="heading">
        <h2>
          {home
            ? "People balances"
            : filter
              ? "Archived contacts"
              : "All contacts"}
        </h2>
        {home ? (
          <Link href={base + "people"}>
            View all <ArrowRight />
          </Link>
        ) : (
          <small>
            {list.length} {list.length === 1 ? "person" : "people"}
          </small>
        )}
      </div>
      {!list.length && (
        <div className="empty">
          {totalContacts ? (
            "No matching contacts."
          ) : home ? (
            "Add someone to start a ledger."
          ) : (
            <Link href="/profile">
              Open Profile to add your first contact →
            </Link>
          )}
        </div>
      )}
      {list.map((c) => (
        <Link className="row" href={base + "people/" + c.id} key={c.id}>
          <Avatar user={c} />
          <div className="grow">
            {c.name}
            <small>
              {c.linked_user_id ? "Synced · " : people ? "Private · " : null}
              {status(balance(c))}
            </small>
          </div>
          <strong className={sign(balance(c))}>
            {hidden ? "••••" : money(balance(c))}
          </strong>
          <ChevronRight size={16} />
        </Link>
      ))}
    </section>
  );
}
