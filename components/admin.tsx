"use client";
import {
  RefreshCw,
  ChartColumn,
  Users,
  History,
  ArrowLeft,
  ChevronRight,
  Trash2,
  ArrowDownToLine,
} from "lucide-react";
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
const tabs = [
  ["Overview", ChartColumn],
  ["Accounts", Users],
  ["Audit log", History],
] as const;
const labels: Record<string, string> = {
  remove: "Delete permanently",
  delete: "Schedule deletion",
  suspend: "Suspend",
  resume: "Resume",
  restore: "Restore",
  clear_push: "Clear push devices",
  revoke_qr: "Expire current QR",
  restart_tour: "Replay onboarding",
  purged: "Scheduled purge",
  tour: "Tour completed",
};
function Charts({ users }: { users: Person[] }) {
  const [days, range] = useState(7);
  const bars = Array.from({ length: days }, (_, i) => {
    const day = new Date();
    day.setDate(day.getDate() - days + 1 + i);
    const label = day.toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
    });
    return {
      label,
      n: users.filter(
        (u) => new Date(u.joined).toDateString() === day.toDateString(),
      ).length,
    };
  });
  const max = Math.max(1, ...bars.map((b) => b.n));
  const active = users.filter((u) => u.status === "active").length,
    pending = users.filter((u) => u.status === "pending").length;
  const scale = 360 / (users.length || 1);
  return (
    <div className="admin-charts">
      <section className="panel">
        <div className="admin-head">
          <h2>Registrations</h2>
          <select
            aria-label="Registration period"
            value={days}
            onChange={(e) => range(Number(e.target.value))}
          >
            {[7, 14, 30].map((n) => (
              <option value={n} key={n}>
                {n} days
              </option>
            ))}
          </select>
        </div>
        <strong>New accounts · {bars.reduce((sum, b) => sum + b.n, 0)}</strong>
        <div className="signup-bars">
          {bars.map((b) => (
            <div
              key={b.label}
              title={b.label + " · " + b.n}
              aria-label={b.label + " · " + b.n}
              role="img"
            >
              <span style={{ height: (b.n / max) * 100 + "%" }}>
                {b.n > 0 && <b>{b.n}</b>}
              </span>
            </div>
          ))}
        </div>
        <div className="admin-head">
          <small>{bars[0].label}</small>
          <small>Today</small>
        </div>
      </section>
      <section className="panel">
        <h2>Account status</h2>
        <div
          className="account-ring"
          aria-hidden
          style={{
            background: users.length
              ? `conic-gradient(var(--cyan) ${active * scale}deg,var(--orange) 0 ${(active + pending) * scale}deg,var(--neg) 0)`
              : "var(--line)",
          }}
        >
          <b>{users.length}</b>
        </div>
        {["Active", "Pending deletion", "Suspended"].map((s, i) => (
          <div key={s} className="admin-head">
            <span>
              <i
                style={{
                  background: ["var(--cyan)", "var(--orange)", "var(--neg)"][i],
                }}
              />
              {s}
            </span>
            <b>{[active, pending, users.length - active - pending][i]}</b>
          </div>
        ))}
      </section>
    </div>
  );
}
function Audit({ report, subject }: { report: Report; subject?: string }) {
  const [term, search] = useState(""),
    [action, filter] = useState("");
  const names = new Map(report.users.map((u) => [u.id, u.login || u.name]));
  const events = report.events.filter(
    (e) => !subject || e.subject === subject || e.actor === subject,
  );
  const shown = events.filter(
    (e) =>
      (!action || action === e.action) &&
      [
        e.subject,
        e.actor,
        names.get(e.actor),
        names.get(e.subject),
        e.action,
        labels[e.action],
        date(e.created_at),
      ]
        .join(" ")
        .toLowerCase()
        .includes(term.toLowerCase()),
  );
  function download() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(shown, null, 2)], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "yarapay-audit.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <section className="panel">
      <div className="admin-head">
        <h2>Recent actions</h2>
        <Button variant="ghost" disabled={!shown.length} onClick={download}>
          <ArrowDownToLine size={16} />
          JSON
        </Button>
      </div>
      <small>
        Latest 200 account events · Matches {shown.length}
      </small>
      <div className="admin-filter">
        <input
          placeholder="Search user, ID or date"
          aria-label="Search audit log"
          value={term}
          onChange={(e) => search(e.target.value)}
        />
        <select
          aria-label="Action type"
          value={action}
          onChange={(e) => filter(e.target.value)}
        >
          <option value="">All actions</option>
          {Array.from(new Set(events.map((e) => e.action))).map((a) => (
            <option key={a} value={a}>
              {labels[a] || a}
            </option>
          ))}
        </select>
      </div>
      {!shown.length && <p>No matching actions.</p>}
      {shown.map((e) => (
        <div className="row" key={e.id}>
          <div>
            <strong>
              {labels[e.action] || e.action} ·{" "}
              {names.get(e.subject) || e.subject}
            </strong>
            <small>
              {date(e.created_at)} ·{" "}
              {e.action === "purged"
                ? "Scheduled task"
                : e.actor === e.subject
                  ? "Self-service"
                  : "By " + (names.get(e.actor) || e.actor)}
            </small>
          </div>
        </div>
      ))}
    </section>
  );
}
export default function Admin() {
  const [report, set] = useState<Report>(),
    [error, fail] = useState(""),
    [tab, view] = useState("Overview"),
    [query, search] = useState(""),
    [status, filter] = useState(""),
    [id, open] = useState(""),
    [busy, block] = useState(false),
    [danger, show] = useState(false),
    [confirmation, type] = useState(""),
    [message, notify] = useState("");
  useEffect(() => {
    const sub = db?.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") location.replace("/login");
    });
    request()
      .then(set)
      .catch((e) => fail(e.message));
    return () => sub?.data.subscription.unsubscribe();
  }, []);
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
  function select(uid = "") {
    open(uid);
    show(false);
    type("");
    notify("");
    fail("");
    window.scrollTo(0, 0);
  }
  async function update(operation?: string) {
    if (busy) return;
    if (
      operation &&
      operation !== "remove" &&
      !confirm(
        (operation === "delete"
          ? "Schedule deletion after 7 days"
          : labels[operation]) +
          " for " +
          (person?.login || id) +
          "?",
      )
    )
      return;
    block(true);
    fail("");
    notify("");
    try {
      if (operation) {
        await request({
          operation,
          target: id,
          ...(operation === "remove" ? { confirmation } : {}),
        });
        if (operation === "remove") select();
        notify(
          operation === "remove"
            ? "Account permanently deleted."
            : labels[operation] + " completed.",
        );
      }
      set(await request());
    } catch (e) {
      set(undefined);
      fail((e as Error).message);
    } finally {
      block(false);
    }
  }
  if (!report)
    return (
      <main className="auth access">
        <section>
          <Brand />
          {error ? (
            <>
              <p role="alert">{error}</p>
              <Button onClick={() => update()}>Retry</Button>
              <Link href="/login">Sign in</Link>
            </>
          ) : (
            <p>Checking access…</p>
          )}
        </section>
      </main>
    );
  return (
    <main className="shell admin-shell">
      <div className="admin-layout">
        <aside>
          <Brand />
          <small>Administration</small>
          <div className="admin-links">
            {tabs.map(([name, Icon]) => (
              <button
                disabled={busy}
                key={name}
                aria-current={tab === name ? "page" : undefined}
                onClick={() => {
                  view(name);
                  select();
                }}
              >
                <Icon size={19} />
                {name}
              </button>
            ))}
          </div>
          <Link href="/overview">
            <ArrowLeft size={16} />
            Back to app
          </Link>
        </aside>
        <div className="operations">
          <div className="admin-head">
            <h1>{tab}</h1>
            <Button
              aria-label="Refresh dashboard"
              variant="outline"
              disabled={busy}
              onClick={() => update()}
            >
              <RefreshCw size={18} />
            </Button>
          </div>
          {message && <p role="status">{message}</p>}
          {tab === "Overview" && (
            <>
              <div className="metrics">
                {Object.entries({
                  "Registered accounts": users.length,
                  "Ledger entries": total("entries"),
                  "Shared bills": total("bills"),
                  "Push devices": total("devices"),
                }).map(([label, n]) => (
                  <section className="panel" key={label}>
                    <small>{label}</small>
                    <h2>{n.toLocaleString()}</h2>
                  </section>
                ))}
              </div>
              <Charts users={users} />
              <section className="panel">
                <h2>Latest registrations</h2>
                {users.slice(0, 5).map((u) => (
                  <button
                    className="row"
                    key={u.id}
                    onClick={() => {
                      view("Accounts");
                      select(u.id);
                    }}
                  >
                    <span>
                      {u.name || u.login}
                      <small>{date(u.joined)}</small>
                    </span>
                    <ChevronRight size={16} />
                  </button>
                ))}
              </section>
            </>
          )}
          {tab === "Accounts" &&
            (!person ? (
              <>
                <div className="admin-filter">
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
                </div>
                <section className="panel">
                  Accounts found · {matches.length}
                  {matches.map((u) => (
                    <button
                      key={u.id}
                      className="row"
                      onClick={() => select(u.id)}
                    >
                      <span className="grow">
                        {u.name || "Incomplete profile"}
                        <small>{u.login}</small>
                      </span>
                      <span className="admin-state">{u.status}</span>
                    </button>
                  ))}
                </section>
              </>
            ) : (
              <>
                <section className="panel">
                  <Button
                    variant="ghost"
                    disabled={busy}
                    onClick={() => select()}
                  >
                    ← Accounts
                  </Button>
                  <h2>{person.name || person.login}</h2>
                  {Object.entries(person).map(([key, value]) => (
                    <div key={key} className="row">
                      <strong>
                        {{
                          last: "Last sign-in",
                          id: "Account ID",
                          deadline: "Deletion due",
                        }[key] || key}
                      </strong>
                      <span>
                        {["joined", "last", "deadline"].includes(key)
                          ? date(String(value || ""))
                          : (value ?? "—")}
                      </span>
                    </div>
                  ))}
                </section>
                {report.protectedIds.includes(id) ? (
                  <p>Protected administrator</p>
                ) : (
                  <section className="panel">
                    <h2>Account controls</h2>
                    <div className="admin-tabs">
                      {[
                        ...(person.status === "pending"
                          ? ["restore"]
                          : person.status === "suspended"
                            ? ["resume"]
                            : ["suspend", "delete"]),
                        "clear_push",
                        "revoke_qr",
                        "restart_tour",
                      ].map((op) => (
                        <Button
                          key={op}
                          disabled={busy}
                          variant="outline"
                          onClick={() => update(op)}
                        >
                          {labels[op]}
                        </Button>
                      ))}
                    </div>
                    {danger ? (
                      <div className="delete-confirm">
                        <h3>Delete this account immediately?</h3>
                        <p>
                          This permanently removes the login, profile and ledger
                          without the seven-day recovery period. Friends retain
                          their copies of shared entries.
                        </p>
                        <label>
                          Type <strong>{person.login || id}</strong> to confirm
                          <input
                            value={confirmation}
                            onChange={(e) => type(e.target.value)}
                            autoComplete="off"
                          />
                        </label>
                        <Button
                          disabled={
                            busy || confirmation !== (person.login || id)
                          }
                          variant="destructive"
                          onClick={() => update("remove")}
                        >
                          Permanently delete account
                        </Button>
                        <Button
                          disabled={busy}
                          variant="ghost"
                          onClick={() => {
                            show(false);
                            type("");
                          }}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <Button
                        variant="destructive"
                        disabled={busy}
                        onClick={() => show(true)}
                      >
                        <Trash2 size={16} />
                        Delete immediately
                      </Button>
                    )}
                  </section>
                )}
                <Audit report={report} subject={id} />
              </>
            ))}
          {tab === "Audit log" && <Audit report={report} />}
        </div>
      </div>
    </main>
  );
}
