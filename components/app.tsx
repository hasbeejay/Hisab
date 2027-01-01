"use client";
import Link from "next/link";
import { Preferences } from "./preferences";
import { Install } from "./install";
import { Friends } from "./friends";
import { Inbox, Settlement } from "./settlement";
import { PhotoPicker } from "./photo";
import { Bell } from "lucide-react";
import { useState, useEffect, useRef, useLayoutEffect } from "react";
import {
  LayoutDashboard,
  UsersRound,
  ArrowLeftRight,
  ReceiptText,
  Settings,
  Plus,
  UserRoundPlus,
  UserRound,
  ArrowUpRight,
  ArrowDownLeft,
  ArrowRight,
  ChevronRight,
  Eye,
  EyeOff,
  Search,
  Utensils,
  Car,
  ShoppingBag,
  Plane,
  Popcorn,
  HandCoins,
  Banknote,
  Ellipsis,
  LogOut,
  Scale,
  ArrowLeft,
} from "lucide-react";
import { Auth, Brand } from "./auth";
import { Button } from "./ui/button";
import { Editor, type Mode } from "./editor";
import { Swipe } from "./swipe";
import { FriendQR } from "./friend-qr";
import { db, read, markPaid, save, type Data, type Contact } from "../lib/data";
import {
  type Entry,
  categories,
  decimal,
  labels,
  ledger,
  signed,
} from "../lib/ledger";
type Props = { demo: boolean; page: string; id?: string };
const navigation = [
  ["overview", "Overview", LayoutDashboard],
  ["people", "People", UsersRound],
  ["transactions", "Transactions", ArrowLeftRight],
  ["expenses", "Expenses", ReceiptText],
  ["profile", "Profile", UserRound],
] as const;
const colors = [
  "var(--apricot)",
  "#ded4fa",
  "var(--coral)",
  "#f9d9bf",
  "#c1b7e0",
  "#f5c8ce",
];
function Avatar({ user }: { user: { name: string; avatar: string | null } }) {
  return (
    <i
      className="avatar"
      style={{
        backgroundColor:
          colors[
            Array.from(user.name).reduce(
              (index, letter) =>
                (index * 31 + letter.charCodeAt(0)) % colors.length,
              0,
            )
          ],
        backgroundImage: user.avatar
          ? "url(" + JSON.stringify(user.avatar) + ")"
          : undefined,
      }}
    >
      {!user.avatar &&
        user.name
          .split(/\s+/)
          .slice(0, 2)
          .map((x) => x[0])
          .join("")
          .toUpperCase()}
    </i>
  );
}
export default function App(props: Props) {
  const { page, demo } = props;
  const [data, set] = useState<Data>(),
    [error, fail] = useState("");
  const onboarding = page === "onboarding";
  const auth = ["", "login", "register", "recover", "reset"].includes(page);
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production")
      void navigator.serviceWorker
        .register("/sw.js")
        .catch(() => console.warn("Offline fallback unavailable"));
    function restore(event: PageTransitionEvent) {
      if (event.persisted && !demo) location.reload();
    }
    const viewport = window.visualViewport;
    function fitScreen() {
      if (!viewport || viewport.scale !== 1) return;
      document.documentElement.style.setProperty(
        "--visible-height",
        viewport.height + "px",
      );
      document.documentElement.style.setProperty(
        "--keyboard",
        Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) +
          "px",
      );
    }
    fitScreen();
    viewport?.addEventListener("resize", fitScreen);
    viewport?.addEventListener("scroll", fitScreen);
    window.addEventListener("pageshow", restore);
    const subscription =
      !demo && !auth
        ? db?.auth.onAuthStateChange((event: string) => {
            if (event === "SIGNED_OUT") location.replace("/login");
          })
        : undefined;
    if (!auth)
      read(demo)
        .then((d) => {
          if (!d.profile && !onboarding) location.replace("/onboarding");
          else if (d.profile && onboarding) location.replace("/overview");
          else set(d);
        })
        .catch((e) => fail(e.message));
    return () => {
      viewport?.removeEventListener("resize", fitScreen);
      viewport?.removeEventListener("scroll", fitScreen);
      window.removeEventListener("pageshow", restore);
      subscription?.data.subscription.unsubscribe();
    };
  }, [auth, demo, onboarding]);
  const owner = data?.profile?.owner_id;
  const last = data?.notifications
    ?.map((n) => n.created_at)
    .sort()
    .at(-1);
  useEffect(() => {
    if (!owner || demo || !db) return;
    let pending = false,
      stopped = false;
    async function refresh() {
      if (document.hidden || pending) return;
      pending = true;
      try {
        const result = await db!
          .from("notifications")
          .select("created_at")
          .order("created_at", { ascending: false })
          .limit(1);
        if (!result.error && result.data?.[0]?.created_at !== last) {
          const next = await read(false);
          if (!stopped && next.profile?.owner_id === owner) set(next);
        }
      } catch {
        /* Retry on the next tick after connection loss. */
      } finally {
        pending = false;
      }
    }
    const timer = setInterval(refresh, 6000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      stopped = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [owner, last, demo]);
  if (auth) return <Auth page={page} />;
  if (error)
    return (
      <main className="auth">
        <section>
          <Brand />
          <p role="alert">{error}</p>
          <Link href="/">Return home</Link>
        </section>
      </main>
    );
  if (!data)
    return (
      <main aria-label="Loading ledger" className="skeleton">
        <div />
        <div />
        <div />
      </main>
    );
  if (!data.profile)
    return (
      <Editor
        mode={{ type: "profile" }}
        d={data}
        demo={demo}

        close={() => {}}
        done={() => location.replace("/overview")}
        money={String}
      />
    );
  return (
    <Workspace
      {...props}
      d={data}
      refresh={async () => {
        const latest = await read(demo);
        if (latest.profile?.owner_id === owner) set(latest);
      }}
    />
  );
}
function Workspace({
  d,
  page,
  id,
  demo,
  refresh,
}: Props & { d: Data; refresh: () => Promise<void> }) {
  const route = page + "/" + (id ?? "");
  const [previous, remember] = useState(route);
  const [archived, showArchive] = useState(false);
  const actionPending = useRef(false);
  const [notice, notify] = useState("");
  const [scanCode, setScanCode] = useState("");
  const [busy, lock] = useState(false);
  const newest = (d.notifications ?? [])
    .filter((n) => !n.seen)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const latestNotice = useRef(newest?.id);
  useEffect(() => {
    if (
      newest &&
      latestNotice.current !== newest.id &&
      page !== "notifications"
    )
      notify(newest.actor_name + " " + newest.event);
    latestNotice.current = newest?.id;
  }, [newest, page]);

  const unread = d.notifications?.filter((n) => !n.seen).length ?? 0;
  const profile = d.profile!,
    [mode, open] = useState<Mode | null>(null),
    [query, search] = useState(""),
    [filter, choose] = useState(""),
    [hidden, hide] = useState(false),
    theme = profile.theme,
    [error, fail] = useState("");
  if (previous !== route) {
    remember(route);
    open(null);
    search("");
    choose("");
    showArchive(false);
    fail("");
    notify("");
    setScanCode("");
  }
  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => notify(""), 3500);
    return () => clearTimeout(timeout);
  }, [notice]);
  useLayoutEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    const saved = meta?.getAttribute("content");
    meta?.setAttribute("content", theme === "dark" ? "#312c51" : "#f8f4f0");
    return () => {
      if (saved) meta?.setAttribute("content", saved);
    };
  }, [theme]);
  const base = demo ? "/demo/" : "/",
    home = page === "overview",
    people = page === "people",
    activity = page === "transactions",
    expenses = page === "expenses",
    settings = page === "settings",
    account = page === "profile";
  const byId = new Map(d.contacts.map((c) => [c.id, c])),
    contact = people && id ? byId.get(id) : undefined;
  const { due, owe, sides, balances, running, rows } = ledger(d.transactions);
  const settling = d.contacts.find((c) => c.id === mode?.person);
  const balance = (c: Contact) => balances.get(c.id) ?? 0,
    n = contact ? balance(contact) : 0;
  const money = (v: number) => {
    const [a, b] = decimal(v).split(".");
    return (
      (profile.currency === "PKR" ? "Rs. " : profile.currency + " ") +
      a.replace(/\B(?=(\d{3})+(?!\d))/g, ",") +
      (b === "00" ? "" : "." + b)
    );
  };
  const sign = (v: number) => (v > 0 ? "green" : v < 0 ? "red" : "");
  const status = (v: number) =>
    v > 0 ? "Owes you" : v < 0 ? "You owe" : "Settled";
  const active = d.contacts.filter((c) => !c.archived);
  const matches = (s: string) =>
    s.toLowerCase().includes(query.trim().toLowerCase());
  const list = d.contacts
    .filter(
      (c) =>
        (home ? !c.archived : c.archived === (filter === "archived")) &&
        matches(c.name + " " + (c.phone ?? "") + " " + (c.email ?? "")),
    )
    .sort(
      (a, b) =>
        Math.abs(balance(b)) - Math.abs(balance(a)) ||
        a.name.localeCompare(b.name),
    );
  const entries = rows.filter((e) => !contact || e.contact_id === id);
  const { youOwe, theyOwe, toSend } = sides.get(contact?.id ?? "") ?? {
    youOwe: 0,
    theyOwe: 0,
    toSend: 0,
  };
  async function swipe(e: Entry, remove: boolean) {
    if (actionPending.current) return;
    if (
      remove &&
      !confirm(
        e.expense_id
          ? "Delete the entire shared bill and all related entries?"
          : "Delete this mistaken entry for " + money(e.amount) + "?",
      )
    )
      return;
    actionPending.current = true;
    lock(true);
    fail("");
    try {
      if (remove)
        await save(
          demo,
          e.expense_id ? "expenses" : "transactions",
          "delete",
          e.expense_id ?? e.id,
          {},
        );
      else await markPaid(demo, e);
      await refresh();
      notify(remove ? "Entry deleted" : "Paid and archived");
    } catch (err) {
      fail((err as Error).message);
    } finally {
      actionPending.current = false;
      lock(false);
    }
  }
  const transactions = entries.filter(
    (e) =>
      !!e.archived === archived &&
      (!filter || filter === e.kind) &&
      matches(
        [
          byId.get(e.contact_id)?.name,
          e.day,
          e.description,
          e.category,
          labels[e.kind],
        ].join(" "),
      ),
  );
  function create(type: Mode["type"]) {
    open(
      !active.length && ["expense", "transaction"].includes(type) && !contact
        ? { type: "contact" }
        : { type, person: contact?.id },
    );
  }
  if (people && id && !contact)
    return (
      <main className="auth">
        <section>
          <h1>Contact unavailable</h1>
          <Link href={base + "people"}>Return to people</Link>
        </section>
      </main>
    );
  const nav = navigation.map(([slug, title, Icon], i) => (
    <Link
      key={slug}
      href={base + slug}
      aria-current={page === slug ? "page" : undefined}
    >
      <Icon size={18} />
      <span>{title}</span>
      <b>{["Home", "People", "Activity", "Expenses", "Profile"][i]}</b>
    </Link>
  ));
  const date = (s: string) =>
    new Date(s + "T12:00:00").toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  const addPerson = (
    <Button variant="outline" onClick={() => create("contact")}>
      <UserRoundPlus />
      Add contact
    </Button>
  );
  const addEntry = (
    <Button onClick={() => create("transaction")}>
      <Plus />
      {active.length || contact ? "Add transaction" : "Add first contact"}
    </Button>
  );
  const splitBill = (
    <Button variant="outline" onClick={() => create("expense")}>
      <ReceiptText />
      {active.length ? "Split bill" : "Add a person to split bills"}
    </Button>
  );
  const directory = (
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
          <small>{list.length} people</small>
        )}
      </div>
      {!list.length && (
        <div className="empty">
          {d.contacts.length
            ? "No matching contacts."
            : "Add someone to start a ledger."}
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
  const timeline = (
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
            onClick={() => showArchive(!archived)}
          >
            {archived ? "Show active" : "Archive"} (
            {entries.filter((e) => !!e.archived !== archived).length})
          </button>
        )}
      </div>
      {!transactions.length && (
        <div className="empty">
          {entries.length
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
            onAction={(remove) => swipe(e, remove)}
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
              onClick={() =>
                open(
                  e.expense_id
                    ? { type: "expense", id: e.expense_id }
                    : { type: "transaction", id: e.id },
                )
              }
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
                    {status(running.get(e.id)!)}{" "}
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
  const metric = (positive: boolean, value: number, title: string) => (
    <section className={positive ? "metric incoming" : "metric outgoing"}>
      <div>
        <i className={positive ? "up" : "down"}>
          {positive ? <ArrowDownLeft /> : <ArrowUpRight />}
        </i>
        {title}
      </div>
      <strong className={positive ? "green" : "red"}>
        {hidden ? "••••" : money(value)}
      </strong>
      {!contact && (
        <small>
          {
            [...balances.values()].filter((v) => (positive ? v > 0 : v < 0))
              .length
          }{" "}
          contacts
        </small>
      )}
    </section>
  );
  const summary = (
    <div className={contact ? "summary bilateral" : "summary overview-cards"}>
      {metric(false, contact ? youOwe : owe, "You owe")}
      {contact && (
        <section className="difference">
          {!!n && (
            <button
              className="card-action"
              aria-label={n > 0 ? "Request money" : "Record payment"}
              onClick={() => {
                if (n > 0 && !demo && !contact.linked_user_id) {
                  fail(
                    "Connect as friends to send requests. Use Settle for private repayments.",
                  );
                  return;
                }
                open({
                  type: n > 0 ? "request" : "settle",
                  person: contact.id,
                });
              }}
            />
          )}
          <div>
            <Scale size={18} />
            {toSend > 0 ? "You pay" : toSend < 0 ? "You request" : "Settled"}
          </div>
          <strong className={sign(n)}>{hidden ? "••••" : money(toSend)}</strong>
          <small>
            {toSend
              ? toSend > 0
                ? "Record paid"
                : "Send request"
              : "All clear"}
          </small>
        </section>
      )}
      {metric(
        true,
        contact ? theyOwe : due,
        contact ? "They owe" : "Owed to you",
      )}
    </div>
  );
  return (
    <div
      data-theme={theme}
      data-font={profile.font ?? "system"}
      className={"shell page-" + page}
    >
      <header>
        <div className="wrap">
          <Link href={base + "overview"}>
            <Brand />
          </Link>
          <nav>
            <Slider route={route} />
            {nav}
          </nav>
          <div className="tools">
            {(home || contact) && (
              <button
                aria-label={hidden ? "Show amounts" : "Hide amounts"}
                aria-pressed={hidden}
                onClick={() => hide(!hidden)}
              >
                {hidden ? <EyeOff /> : <Eye />}
              </button>
            )}
            {
              <Link
                className="bell"
                aria-label={unread + " unread notifications"}
                href={base + "notifications"}
              >
                <Bell />
                {unread > 0 && <b>{unread}</b>}
              </Link>
            }
            <Link href={base + "settings"} aria-label="App settings">
              <Settings />
            </Link>
            <Link href={base + "profile"} aria-label="Profile">
              <Avatar user={profile} />
            </Link>
          </div>
        </div>
      </header>
      <main className="wrap page-body" key={route}>
        {demo && (
          <div className="demo">
            Demo ledger <Link href="/register">Create account</Link>
            <Link href="/login">Log in</Link>
          </div>
        )}
        {contact && (
          <Link className="back-link" href={base + "people"}>
            <ArrowLeft size={16} /> People
          </Link>
        )}
        <div className={"heading intro" + (contact ? " personal" : "")}>
          <div className="intro-title">
            {contact && <Avatar user={contact} />}
            <div>
              <h1>
                {contact?.name ??
                  (page === "notifications" ? "Notifications" : null) ??
                  (home
                    ? "Overview"
                    : settings
                      ? "App settings"
                      : (navigation.find((x) => x[0] === page)?.[1] ??
                        "Page unavailable"))}
              </h1>
              <p>
                {home
                  ? "Welcome back, " +
                    profile.name.split(" ")[0] +
                    ". " +
                    active.length +
                    (active.length === 1
                      ? " active contact"
                      : " active contacts")
                  : contact
                    ? [
                        contact.linked_user_id
                          ? "Synced ledger"
                          : "Private ledger",
                        contact.phone,
                        contact.email,
                        contact.notes,
                        contact.archived ? "Archived" : "",
                      ]
                        .filter(Boolean)
                        .join(" · ")
                    : expenses
                      ? "Divide a bill and record everyone’s share."
                      : activity
                        ? "Search and manage your ledger."
                        : people
                          ? "Your personal contact ledgers."
                          : ""}
              </p>
            </div>
          </div>
          <div className="actions">
            {contact && (
              <>
                {!!n && (
                  <Button variant="outline" onClick={() => create("settle")}>
                    <Scale />
                    Settle
                  </Button>
                )}
              </>
            )}
            {(contact || activity) && addEntry}
            {(activity || expenses || (home && !!active.length)) && splitBill}
          </div>
        </div>
        {error && <p role="alert">{error}</p>}
        {(home || contact) && summary}
        {page === "notifications" && (
          <Inbox
            demo={demo}
            d={d}
            refresh={refresh}
            pay={(person, requested) =>
              open({ type: "settle", person, requested })
            }
          />
        )}
        {!demo && page === "notifications" && (
          <Friends d={d} refresh={refresh} scanned={scanCode} />
        )}
        {account && (
          <section className="panel">
            <div className="row">
              <Avatar user={profile} />
              <div className="grow">
                {profile.name}
                <small>
                  {d.username && "@" + d.username + " · "}
                  {profile.currency}
                </small>
              </div>
              <Button variant="outline" onClick={() => create("profile")}>
                Edit profile
              </Button>
            </div>
            <PhotoPicker
              onPhoto={async (avatar) => {
                await save(demo, "profiles", "update", "", { avatar });
                await refresh();
              }}
            />
            <Link className="row" href={base + "settings"}>
              <Settings />
              App settings
            </Link>
          </section>
        )}
        {(account || (people && !contact)) && (
          <FriendQR
            demo={demo}
            profile={profile}
            compact={!account}
            refresh={refresh}
            addContact={people ? addPerson : null}
            scanned={(code) => {
              setScanCode(code);
              const panel =
                document.querySelector<HTMLDetailsElement>(".connections");
              if (panel) {
                panel.open = true;
                panel.scrollIntoView({ block: "center" });
              }
            }}
          />
        )}
        {!demo && (account || (people && !contact)) && (
          <details className="connections">
            <summary>
              <UserRoundPlus size={19} />
              Friends &amp; requests
              {d.friendships?.some(
                (f) => !f.accepted && f.recipient === profile.owner_id,
              ) && <strong>Pending</strong>}
            </summary>
            <Friends d={d} refresh={refresh} scanned={scanCode} />
          </details>
        )}

        {(activity || expenses) && (
          <div className="activity-tabs">
            <Link
              href={base + "transactions"}
              aria-current={activity ? "page" : undefined}
            >
              Transactions
            </Link>
            <Link
              href={base + "expenses"}
              aria-current={expenses ? "page" : undefined}
            >
              <ReceiptText />
              Shared expenses
            </Link>
          </div>
        )}
        {(people || activity) && (
          <div className="filters">
            <label>
              <Search size={17} />
              <input
                aria-label="Search"
                placeholder={
                  people && !contact ? "Search contacts" : "Search transactions"
                }
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            <select
              aria-label="Filter"
              value={filter}
              onChange={(e) => choose(e.target.value)}
            >
              {people && !contact ? (
                <>
                  <option value="">Active</option>
                  <option value="archived">Archived</option>
                </>
              ) : (
                <>
                  <option value="">All types</option>
                  {Object.entries(labels).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </>
              )}
            </select>
          </div>
        )}
        {home ? (
          <div className="home-directory">{directory}</div>
        ) : contact || activity ? (
          timeline
        ) : people ? (
          directory
        ) : null}
        {expenses && (
          <section className="panel">
            <h2>Shared bills</h2>
            {!d.expenses.length && (
              <div className="empty">
                No bills yet. Add contacts and split your first expense.
              </div>
            )}
            {[...d.expenses]
              .sort((a, b) => b.day.localeCompare(a.day))
              .map((b) => (
                <button
                  key={b.id}
                  className="row"
                  onClick={() => open({ type: "expense", id: b.id })}
                >
                  <ReceiptText />
                  <div className="grow">
                    {b.description || b.category}
                    <small>
                      {date(b.day)} · Paid by{" "}
                      {b.payer ? byId.get(b.payer)?.name : "you"}
                    </small>
                  </div>
                  {money(b.amount)}
                </button>
              ))}
          </section>
        )}
        {settings && (
          <section className="panel">
            <Preferences demo={demo} profile={profile} refresh={refresh} />
            {!demo && <Install />}
            <button
              className="row"
              onClick={async () => {
                if (!demo) {
                  const { error } = await db!.auth.signOut();
                  if (error) {
                    fail(error.message);
                    return;
                  }
                } else sessionStorage.removeItem("hisab-demo-v1");
                location.replace("/");
              }}
            >
              <LogOut />
              {demo ? "Clear demo and exit" : "Sign out"}
            </button>
          </section>
        )}
      </main>
      <nav className="bottom" aria-label="Main navigation">
        <Slider route={route} />
        {nav.slice(0, 2)}
        <button
          aria-label={
            active.length || contact ? "Add transaction" : "Add first contact"
          }
          onClick={() =>
            !active.length && !contact
              ? location.assign(base + "people")
              : create("transaction")
          }
        >
          <Plus />
        </button>
        {expenses ? (
          <Link href={base + "transactions"} aria-current="page">
            <ArrowLeftRight />
            <b>Activity</b>
          </Link>
        ) : (
          nav[2]
        )}
        {nav[4]}
      </nav>
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
      {mode &&
      (mode.type === "settle" || mode.type === "request") &&
      settling ? (
        <Settlement
          demo={demo}
          person={settling}
          request={mode.type === "request"}
          requested={mode.requested}
          sides={sides.get(settling.id) ?? { youOwe: 0, theyOwe: 0 }}
          money={money}
          close={() => open(null)}
          done={(message) => {
            open(null);
            notify(message);
            void refresh().catch((e) => fail(e.message));
          }}
        />
      ) : (
        mode && (
          <Editor
            mode={mode}
            demo={demo}
            d={{ ...d, profile: { ...profile, theme } }}
            money={money}

            close={() => open(null)}
            done={() => {
              open(null);
              void refresh().catch((err) => fail(err.message));
            }}
          />
        )
      )}
    </div>
  );
}

function Slider({ route }: { route: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const pill = ref.current!,
      bar = pill.parentElement!;
    function move() {
      const target = bar.querySelector<HTMLElement>('[aria-current="page"]');
      pill.style.opacity = target ? "1" : "0";
      if (!target) return;
      pill.style.width = target.offsetWidth + "px";
      pill.style.height = target.offsetHeight + "px";
      pill.style.transform =
        "translate3d(" + target.offsetLeft + "px," + target.offsetTop + "px,0)";
    }
    move();
    const observer = new ResizeObserver(move);
    observer.observe(bar);
    const controller = new AbortController(),
      options = { signal: controller.signal };
    let origin: number | null = null,
      dragging = false;
    bar.addEventListener(
      "pointerdown",
      (event) => {
        if (
          !event.isPrimary ||
          event.button !== 0 ||
          !(event.target as Element).closest("a")
        )
          return;
        origin = event.clientX;
      },
      options,
    );
    bar.addEventListener(
      "pointermove",
      (event) => {
        if (origin === null || !event.isPrimary) return;
        if (!dragging && Math.abs(event.clientX - origin) < 9) return;
        dragging = true;
        bar.setPointerCapture(event.pointerId);
        pill.classList.add("dragging");
        const x = Math.min(
          bar.clientWidth - pill.offsetWidth,
          Math.max(
            0,
            event.clientX -
              bar.getBoundingClientRect().left -
              pill.offsetWidth / 2,
          ),
        );
        pill.style.transform =
          "translate3d(" +
          x +
          "px," +
          (bar.clientHeight - pill.offsetHeight) / 2 +
          "px,0)";
      },
      options,
    );
    function release(event: PointerEvent) {
      origin = null;
      if (!dragging) return;
      dragging = false;
      pill.classList.remove("dragging");
      const link = document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest("a");
      if (
        event.type === "pointerup" &&
        link &&
        bar.contains(link) &&
        !link.hasAttribute("aria-current")
      )
        link.click();
      else move();
    }
    bar.addEventListener("pointerup", release, options);
    bar.addEventListener("pointercancel", release, options);
    bar.addEventListener("dragstart", (e) => e.preventDefault(), options);
    return () => {
      observer.disconnect();
      controller.abort();
      pill.classList.remove("dragging");
    };
  }, [route]);
  return <span className="slider" ref={ref} aria-hidden="true" />;
}
