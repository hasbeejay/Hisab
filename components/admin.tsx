"use client";
import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { db } from "../lib/data";
import { Brand } from "./auth";
import { Button } from "./ui/button";
type Person = {
  id: string;
  name: string | null;
  login: string;
  joined: string;
  last: string;
  currency: string;
  status: string;
  deadline: string;
  contacts: number;
  entries: number;
  bills: number;
  devices: number;
  friends: number;
};
type Report = {
  users: Person[];
  events: {
    id: number;
    subject: string;
    actor: string;
    action: string;
    created_at: string;
  }[];
  protectedIds: string[];
};
const date = (value: string) =>
  value ? new Date(value).toLocaleString() : "—";
async function request(body?: object) {
  const token = (await db?.auth.getSession())?.data.session?.access_token;
  if (!token) throw Error("Sign in with an administrator account.");
  const res = await fetch("/api/yara-admin", {
    cache: "no-store",
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw Error(data.error);
  return data;
}
export default function Admin() {
  const [report, set] = useState<Report>(),
    [error, fail] = useState(""),
    [tab, view] = useState("Overview"),
    [query, search] = useState(""),
    [status, filter] = useState(""),
    [id, open] = useState(""),
    [busy, block] = useState(false);
  useEffect(() => {
    const sub = db?.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") location.replace("/login");
    });
    request()
      .then(set)
      .catch((e) => fail(e.message));
    return () => sub?.data.subscription.unsubscribe();
  }, []);
  async function update(operation?: string) {
    if (
      operation &&
      !confirm(
        (operation === "delete"
          ? "Schedule permanent deletion after 7 days for"
          : operation + " account for") +
          " " +
          person?.login +
          "?",
      )
    )
      return;
    block(true);
    fail("");
    try {
      if (operation) await request({ operation, target: id });
      set(await request());
    } catch (e) {
      set(undefined);
      fail((e as Error).message);
    } finally {
      block(false);
    }
  }
  const users = report?.users ?? [],
    person = users.find((u) => u.id === id);
  const matches = users.filter(
    (u) =>
      (!status || u.status === status) &&
      [u.id, u.name, u.login]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const total = (k: "contacts" | "entries" | "bills" | "devices") =>
    users.reduce((n, u) => n + u[k], 0);
  const byId = (uid: string) => users.find((u) => u.id === uid)?.login || uid;
  return (
    <main className="shell">
      <div className="operations">
        <div className="flex items-center justify-between">
          <Brand />
          {report && (
            <Button
              aria-label="Refresh dashboard"
              disabled={busy}
              variant="ghost"
              onClick={() => update()}
            >
              <RefreshCw size={19} />
            </Button>
          )}
        </div>
        <h1>Administration</h1>
        {error && (
          <p role="alert">
            {error} <Link href="/login">Sign in</Link>
          </p>
        )}
        {!report && !error && <p>Checking access…</p>}
        {report && (
          <>
            <div className="admin-tabs">
              {["Overview", "Accounts", "Audit log"].map((t) => (
                <Button
                  key={t}
                  variant={t === tab ? "default" : "outline"}
                  onClick={() => {
                    view(t);
                    open("");
                  }}
                >
                  {t}
                </Button>
              ))}
            </div>
            {tab === "Overview" && (
              <>
                <div className="metrics">
                  {Object.entries({
                    "Registered accounts": users.length,
                    "Active accounts": users.filter(
                      (u) => u.status === "active",
                    ).length,
                    "Pending deletion": users.filter(
                      (u) => u.status === "pending",
                    ).length,
                    Suspended: users.filter((u) => u.status === "suspended")
                      .length,
                    Contacts: total("contacts"),
                    "Ledger entries": total("entries"),
                    "Shared bills": total("bills"),
                    "Push subscriptions": total("devices"),
                  }).map(([label, n]) => (
                    <section key={label} className="panel">
                      <small>{label}</small>
                      <h2>{n}</h2>
                    </section>
                  ))}
                </div>
                <section className="panel">
                  <h2>Registrations · last 7 days</h2>
                  {Array.from({ length: 7 }, (_, i) => {
                    const d = new Date();
                    d.setDate(d.getDate() - 6 + i);
                    const n = users.filter(
                      (u) =>
                        new Date(u.joined).toDateString() === d.toDateString(),
                    ).length;
                    return (
                      <div className="trend" key={i}>
                        {d.toLocaleDateString(undefined, { weekday: "short" })}
                        <meter value={n} max={users.length || 1} />
                        {n}
                      </div>
                    );
                  })}
                </section>
              </>
            )}
            {tab === "Accounts" &&
              (!person ? (
                <>
                  <input
                    aria-label="Search accounts"
                    placeholder="Name, login or account ID"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                  <select
                    aria-label="Account status"
                    value={status}
                    onChange={(e) => filter(e.target.value)}
                  >
                    <option value="">All statuses</option>
                    {["active", "suspended", "pending"].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                  <section className="panel">
                    {matches.length} accounts
                    {matches.map((u) => (
                      <button
                        key={u.id}
                        className="row"
                        onClick={() => open(u.id)}
                      >
                        <span className="grow">
                          {u.name || "Incomplete profile"}
                          <small>{u.login}</small>
                        </span>
                        {u.status}
                      </button>
                    ))}
                  </section>
                </>
              ) : (
                <section className="panel">
                  <Button variant="ghost" onClick={() => open("")}>
                    ← Accounts
                  </Button>
                  <h2>{person.name}</h2>
                  {Object.entries(person).map(([key, value]) => (
                    <div key={key} className="row">
                      <strong>{key}</strong>
                      <span>
                        {["joined", "last", "deadline"].includes(key)
                          ? date(String(value || ""))
                          : (value ?? "—")}
                      </span>
                    </div>
                  ))}
                  <div className="admin-tabs">
                    {report.protectedIds.includes(id)
                      ? "Protected administrator"
                      : (person.status === "pending"
                          ? ["restore"]
                          : person.status === "suspended"
                            ? ["resume"]
                            : ["suspend", "delete"]
                        ).map((op) => (
                          <Button
                            key={op}
                            disabled={busy}
                            variant={
                              op === "delete" ? "destructive" : "outline"
                            }
                            onClick={() => update(op)}
                          >
                            {op === "delete" ? "Schedule deletion" : op}
                          </Button>
                        ))}
                  </div>
                </section>
              ))}
            {tab === "Audit log" && (
              <section className="panel">
                <h2>Latest account actions</h2>
                {!report.events.length && <p>No actions recorded.</p>}
                {report.events.map((e) => (
                  <div key={e.id} className="row">
                    <div>
                      <strong>
                        {e.action} · {byId(e.subject)}
                      </strong>
                      <small>
                        {date(e.created_at)} ·{" "}
                        {e.action === "purged"
                          ? "Scheduled task"
                          : byId(e.actor)}
                      </small>
                    </div>
                  </div>
                ))}
              </section>
            )}
          </>
        )}
      </div>
    </main>
  );
}
