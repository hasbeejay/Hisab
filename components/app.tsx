"use client";
import Link from "next/link";
import { Install } from "./install";
import { Friends, Inbox } from "./friends";
import { Bell } from "lucide-react";
import { useState, useEffect } from "react";
import {
  LayoutDashboard,
  UsersRound,
  ArrowLeftRight,
  ReceiptText,
  Settings,
  Plus,
  UserRoundPlus,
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
  Moon,
  Sun,
  LogOut,
  Scale,
  ArrowLeft,
} from "lucide-react";
import { Auth, Brand } from "./auth";
import { Button } from "./ui/button";
import { Editor, type Mode } from "./editor";
import { db, read, save, type Data, type Contact } from "../lib/data";
import {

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
  ["settings", "Settings", Settings],
] as const;
const colors = [
  "#ffe2cb",
  "#dae6ff",
  "#f4dbf0",
  "#d7f2eb",
  "#e5defa",
  "#ffedba",
];
function Avatar({ user }: { user: { name: string; avatar: string | null } }) {
  return (
    <i
      className="avatar"
      style={{
        backgroundColor: colors[user.name.charCodeAt(0) % 6],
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
          if (!d.profile && page !== "onboarding")
            location.replace("/onboarding");
          else if (d.profile && page === "onboarding")
            location.replace("/overview");
          else set(d);
        })
        .catch((e) => fail(e.message));
    return () => {
      viewport?.removeEventListener("resize", fitScreen);
      viewport?.removeEventListener("scroll", fitScreen);
      window.removeEventListener("pageshow", restore);
      subscription?.data.subscription.unsubscribe();
    };
  }, [auth, demo, page]);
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
    const timer = setInterval(refresh, 12000);
    window.addEventListener("focus", refresh);
    return () => {
      stopped = true;
      clearInterval(timer);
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
        balance={0}
        close={() => {}}
        done={() => location.replace("/overview")}
        money={String}
      />
    );
  return <Workspace {...props} d={data} />;
}
function Workspace({ d, page, id, demo }: Props & { d: Data }) {
  const unread = d.notifications?.filter((n) => !n.seen).length ?? 0;
  const profile = d.profile!,
    [mode, open] = useState<Mode | null>(null),
    [query, search] = useState(""),
    [filter, choose] = useState(""),
    [hidden, hide] = useState(false),
    [theme, change] = useState(profile.theme),
    [error, fail] = useState("");
  const base = demo ? "/demo/" : "/",
    home = page === "overview",
    people = page === "people",
    activity = page === "transactions",
    expenses = page === "expenses",
    settings = page === "settings" || page === "profile";
  const byId = new Map(d.contacts.map((c) => [c.id, c])),
    contact = people && id ? byId.get(id) : undefined;
  const { due, owe, sides, balances, running, rows } = ledger(d.transactions);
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
  const {youOwe,theyOwe,toSend}=sides.get(contact?.id??"")??{youOwe:0,theyOwe:0,toSend:0}
  const transactions = entries.filter(
    (e) =>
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
      aria-current={page === slug || (settings && i === 4) ? "page" : undefined}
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
      Add person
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
      {list.slice(0, home ? 5 : undefined).map((c) => (
        <Link className="row" href={base + "people/" + c.id} key={c.id}>
          <Avatar user={c} />
          <div className="grow">
            {c.name}
            <small>
              {c.linked_user_id && "Friend · "}
              {status(balance(c))}
            </small>
          </div>
          <strong className={sign(balance(c))}>{hidden?"••••":money(balance(c))}</strong>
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
          <small>{transactions.length} entries</small>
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
        const v = signed(e);
        return (
          <button
            className="row"
            key={e.id}
            disabled={!!e.origin}
            onClick={() =>
              open(
                e.expense_id
                  ? { type: "expense", id: e.expense_id }
                  : { type: "transaction", id: e.id },
              )
            }
          >
            <i className={contact?"category "+(v>0?"up":"down"):"category"}>
              {contact?(v>0?<ArrowUpRight size={20}/>:<ArrowDownLeft size={20}/>):<Icon size={19} />}
            </i>
            <div className="grow">
              {e.description || labels[e.kind]}
              <small>
                {!contact && byId.get(e.contact_id)?.name + " · "}
                {e.kind==="share"?(v>0?"Shared bill · You paid":"Shared bill · They paid"):labels[e.kind]}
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
              <strong className={sign(v)}>{hidden?"••••":money(v)}</strong>
              {contact && (
                <small className={sign(running.get(e.id)!)}>
                  {status(running.get(e.id)!)} {hidden?"••••":money(running.get(e.id)!)}
                </small>
              )}
            </div>
          </button>
        );
      })}
    </section>
  );
  const metric = (positive: boolean, value: number, title: string) => (
    <section className={positive?"metric incoming":"metric outgoing"}>
      <div>
        <i className={positive ? "up" : "down"}>
          {positive ? <ArrowDownLeft /> : <ArrowUpRight />}
        </i>
        {title}
      </div>
      <strong className={positive?"green":"red"}>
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
    <div className={contact?"summary bilateral":"summary overview-cards"}>
      {metric(false,contact?youOwe:owe,"You owe")}
      {contact&&<section className="difference">
        <div><Scale size={18}/>{toSend>0?"You pay":toSend<0?"You request":"Settled"}</div>
        <strong className={sign(n)}>{hidden?"••••":money(toSend)}</strong>
        <small>{toSend?"To settle":"All clear"}</small>
      </section>}
      {metric(true,contact?theyOwe:due,contact?"They owe":"Owed to you")}
    </div>
  );
  return (
    <div data-theme={theme} className={"shell page-" + page}>
      <header>
        <div className="wrap">
          <Link href={base + "overview"}>
            <Brand />
          </Link>
          <nav>{nav}</nav>
          <div className="tools">
          {(home||contact)&&<button aria-label={hidden?"Show amounts":"Hide amounts"} aria-pressed={hidden} onClick={()=>hide(!hidden)}>{hidden?<EyeOff/>:<Eye/>}</button>}
            {!demo && (
              <Link
                className="bell"
                aria-label={unread + " unread notifications"}
                href="/notifications"
              >
                <Bell />
                {unread > 0 && <b>{unread}</b>}
              </Link>
            )}
            <button
              aria-label="Change theme"
              onClick={async () => {
                const next = theme === "light" ? "dark" : "light";
                try {
                  await save(demo, "profiles", "update", "", {
                    name: profile.name,
                    currency: profile.currency,
                    avatar: profile.avatar,
                    theme: next,
                  });
                  change(next);
                } catch (e) {
                  fail((e as Error).message);
                }
              }}
            >
              {theme === "light" ? <Moon /> : <Sun />}
            </button>
            <Link href={base + "profile"} aria-label="Profile">
              <Avatar user={profile} />
            </Link>
          </div>
        </div>
      </header>
      <main className="wrap">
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
        <div className={"heading intro"+(contact?" personal":"")}>
          <div className="intro-title">
          {contact&&<Avatar user={contact}/>}<div>
            <h1>
              {contact?.name ??
                (page === "notifications" ? "Notifications" : null) ??
                (home
                  ? "Overview"
                  : settings
                    ? "Profile & settings"
                    : (navigation.find((x) => x[0] === page)?.[1] ??
                      "Page unavailable"))}
            </h1>
            <p>
              {home
                ? "Welcome back, " +
                  profile.name.split(" ")[0] +
                  ". " + active.length + (active.length===1?" active contact":" active contacts")
                : contact
                  ? [
                      contact.linked_user_id?"Shared ledger":null,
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
          </div></div>
          <div className="actions">
            {home && active.length > 0 && (
              <>
                {addPerson}
                <div className="mobile-split">{splitBill}</div>
              </>
            )}
            {people && !contact && addPerson}
            {contact && (
              <>
                <Button
                  variant="outline"
                  onClick={() => open({ type: "contact", id })}
                >
                  Edit
                </Button>
                {!!n && (
                  <Button variant="outline" onClick={() => create("settle")}>
                    <Scale />
                    Settle
                  </Button>
                )}
              </>
            )}
            {(home || contact || activity) && addEntry}
            {(activity || expenses) && splitBill}
          </div>
        </div>
        {error && <p role="alert">{error}</p>}
        {(home || contact) && summary}
        {!demo && page === "notifications" && <Inbox d={d} />}
        {!demo && page === "notifications" && <Friends d={d} />}
        {!demo && (settings || (people && !contact)) && (
          <details className="connections">
            <summary>
              <UserRoundPlus size={19} />
              Friends &amp; requests
              {d.friendships?.some(
                (f) => !f.accepted && f.recipient === profile.owner_id,
              ) && <strong>Pending</strong>}
            </summary>
            <Friends d={d} />
          </details>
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
          <>
            <div className="panels">
              {timeline}
              {directory}
            </div>
            <div className="foot">
              {splitBill}
              {!demo && <Install compact />}
            </div>
          </>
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
            <div className="row">
              <Avatar user={profile} />
              <div className="grow">
                {profile.name}
                <small>
                  {profile.currency} · {theme} theme
                </small>
              </div>
              <Button variant="outline" onClick={() => create("profile")}>
                Edit profile
              </Button>
            </div>
            {!demo && <Install />}
            <Link className="row" href={base + "expenses"}>
              <ReceiptText />
              Shared expenses
            </Link>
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
        {nav.slice(0, 2)}
        <button
          aria-label={
            active.length || contact ? "Add transaction" : "Add first contact"
          }
          onClick={() => create("transaction")}
        >
          <Plus />
        </button>
        {nav[2]}
        {nav[4]}
      </nav>
      {mode && (
        <Editor
          mode={mode}
          demo={demo}
          d={{ ...d, profile: { ...profile, theme } }}
          money={money}
          balance={n}
          close={() => open(null)}
          done={() => location.reload()}
        />
      )}
    </div>
  );
}
