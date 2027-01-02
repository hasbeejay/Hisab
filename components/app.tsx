"use client";
import Link, { openScreen } from "./screen-link";
import { AccountGate, DeleteAccount, Welcome, offerPush } from "./lifecycle";
import { DeviceSettings, useDeviceOption } from "./device-settings";
import { Preferences } from "./preferences";
import { Install } from "./install";
import { ContactActions } from "./contact-actions";
import { Friends } from "./friends";
import { Inbox, Settlement } from "./settlement";
import { PhotoPicker } from "./photo";
import { Bell, WifiOff } from "lucide-react";
import { useState, useEffect, useRef, useLayoutEffect, useMemo } from "react";
import {
  Settings,
  ChevronRight,
  Pencil,
  Plus,
  UserRoundPlus,
  Eye,
  EyeOff,
  Search,
  ReceiptText,
  LogOut,
  Scale,
  ArrowLeft,
  ArrowLeftRight,
} from "lucide-react";
import { Auth, Brand } from "./auth";
import { Button } from "./ui/button";
import { Editor, type Mode } from "./editor";
import { FriendQR } from "./friend-qr";
import { Avatar } from "./avatar";
import { Slider, navigation } from "./navigation";
import { Summary } from "./workspace/summary";
import { Directory } from "./workspace/directory";
import { Timeline } from "./workspace/timeline";
import {
  clearOfflineCache,
  db,
  read,
  markPaid,
  save,
  saveTheme,
  type Data,
  type Contact,
} from "../lib/data";
import { Drafts } from "./drafts";
import { draftsFor } from "../lib/drafts";
import { disablePush } from "../lib/push";
import { type Entry, decimal, labels, ledger } from "../lib/ledger";
type Props = { page: string; id?: string };

export default function App(props: Props) {
  const { page } = props;
  const [data, set] = useState<Data>(),
    [error, fail] = useState("");
  const onboarding = page === "onboarding";
  const auth = ["", "login", "register"].includes(page);
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production")
      void navigator.serviceWorker
        .register("/sw.js")
        .catch(() => console.warn("Offline support unavailable"));
    function restore(event: PageTransitionEvent) {
      if (event.persisted) location.reload();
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
    const subscription = !auth
      ? db?.auth.onAuthStateChange((event: string) => {
          if (event === "SIGNED_OUT") {
            clearOfflineCache();
            location.replace("/login");
          }
        })
      : undefined;
    if (!auth)
      read()
        .then((d) => {
          if (d.state && d.state.status !== "active") set(d);
          else if (!d.profile && !onboarding) location.replace("/onboarding");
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
  }, [auth, onboarding]);
  const owner = data?.profile?.owner_id;
  const last = useMemo(
    () =>
      data?.notifications?.reduce<string | undefined>(
        (latest, n) =>
          !latest || n.created_at > latest ? n.created_at : latest,
        undefined,
      ),
    [data?.notifications],
  );
  useEffect(() => {
    if (!owner || !db || data?.offline) return;
    let pending = false,
      stopped = false;
    async function refresh() {
      if (document.hidden || pending) return;
      pending = true;
      try {
        const [state, result] = await Promise.all([
          db!.from("account_states").select("status").limit(1),
          db!
            .from("notifications")
            .select("created_at")
            .order("created_at", { ascending: false })
            .limit(1),
        ]);
        if (state.data?.[0] && state.data[0].status !== "active" && !stopped) {
          clearOfflineCache();
          location.reload();
          return;
        }
        if (!result.error && result.data?.[0]?.created_at !== last) {
          const next = await read();
          if (
            !stopped &&
            (next.profile?.owner_id === owner ||
              (next.state && next.state.status !== "active"))
          )
            set(next);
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
  }, [owner, last, data?.offline]);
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
      <main
        className="ledger-loading"
        aria-label="Loading ledger"
        aria-busy="true"
      />
    );
  if (data.state && data.state.status !== "active")
    return <AccountGate state={data.state} />;
  if (
    data.profile &&
    owner &&
    data.state &&
    !data.offline &&
    (data.state.tour_pending || offerPush(owner))
  )
    return (
      <Welcome
        theme={data.profile.theme}
        owner={owner}
        tour={data.state.tour_pending}
      />
    );
  if (!data.profile)
    return (
      <Editor
        mode={{ type: "profile" }}
        d={data}

        close={() => {}}
        done={() => location.replace("/overview")}
        money={String}
      />
    );
  return (
    <Workspace
      {...props}
      d={data}
      onTheme={async (theme) => {
        if (!owner) throw Error("Sign in to change your theme.");
        await saveTheme(owner, theme);
        set((current) =>
          current?.profile?.owner_id === owner
            ? { ...current, profile: { ...current.profile, theme } }
            : current,
        );
      }}
      refresh={async () => {
        const latest = await read();
        if (
          latest.profile?.owner_id === owner ||
          (latest.state && latest.state.status !== "active")
        )
          set(latest);
      }}
    />
  );
}

function Workspace({
  d,
  page,
  id,
  onTheme,
  refresh,
}: Props & {
  onTheme: (theme: string) => Promise<void>;
  d: Data;
  refresh: () => Promise<void>;
}) {
  const route = page + "/" + (id ?? "");
  const [previous, remember] = useState(route);
  const [archived, showArchive] = useState(false);
  const actionPending = useRef(false);
  const [notice, notify] = useState("");
  const [scanCode, setScanCode] = useState("");
  const [busy, lock] = useState(false);
  const [online, setOnline] = useState(
    () => typeof navigator === "undefined" || navigator.onLine,
  );
  useEffect(() => {
    let pending = false;
    const up = () => {
      if (!navigator.onLine || pending || document.hidden) return;
      setOnline(true);
      pending = true;
      void refresh()
        .catch(() => undefined)
        .finally(() => {
          pending = false;
        });
    };
    // WebKit can signal connectivity before the first API request succeeds.
    const retry = d.offline || !online;
    const timer = retry ? window.setInterval(up, 4000) : undefined;
    if (retry) document.addEventListener("visibilitychange", up);
    const down = () => setOnline(false);
    window.addEventListener("online", up);
    window.addEventListener("offline", down);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", up);
      window.removeEventListener("online", up);
      window.removeEventListener("offline", down);
    };
  }, [refresh, d.offline, online]);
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
  const [motion, setMotion] = useDeviceOption("yarapay-reduce-motion");
  const [privacy, setPrivacy] = useDeviceOption("yarapay-hide-balances");
  const [signingOut, setSigningOut] = useState(false);
  const profile = d.profile!,
    [mode, open] = useState<Mode | null>(null),
    [peopleQuery, searchPeople] = useState(""),
    [peopleFilter, filterPeople] = useState(""),
    [entryQuery, searchEntries] = useState(""),
    [entryFilter, filterEntries] = useState(""),
    inDirectory = page === "people" && !id,
    query = inDirectory ? peopleQuery : entryQuery,
    filter = inDirectory ? peopleFilter : entryFilter,
    search = inDirectory ? searchPeople : searchEntries,
    choose = inDirectory ? filterPeople : filterEntries,
    [hidden, hide] = useState(privacy),
    [previewTheme, preview] = useState<string>(),
    theme = previewTheme ?? profile.theme,
    [error, fail] = useState("");
  if (previous !== route) {
    remember(route);
    open(null);
    searchEntries("");
    filterEntries("");
    if (page !== "people") {
      searchPeople("");
      filterPeople("");
    }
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
    meta?.setAttribute("content", theme === "dark" ? "#1f2937" : "#f8f8f5");
    return () => {
      if (saved) meta?.setAttribute("content", saved);
    };
  }, [theme]);
  const base = "/",
    home = page === "overview",
    people = page === "people",
    activity = page === "transactions",
    expenses = page === "expenses",
    settings = page === "settings",
    account = page === "profile";
  const byId = useMemo(
      () => new Map(d.contacts.map((c) => [c.id, c])),
      [d.contacts],
    ),
    contact = people && id ? byId.get(id) : undefined;
  const { due, owe, sides, balances, running, rows } = useMemo(
    () => ledger(d.transactions),
    [d.transactions],
  );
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
  const active = useMemo(
    () => d.contacts.filter((c) => !c.archived),
    [d.contacts],
  );
  const matches = (s: string) =>
    s.toLowerCase().includes(query.trim().toLowerCase());
  const list =
    !home && (!people || contact)
      ? []
      : d.contacts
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
  const entries =
    !activity && !contact
      ? []
      : contact
        ? rows.filter((e) => e.contact_id === id)
        : rows;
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
          e.expense_id ? "expenses" : "transactions",
          "delete",
          e.expense_id ?? e.id,
          {},
        );
      else await markPaid(e);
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
      (!query ||
        matches(
          [
            byId.get(e.contact_id)?.name,
            e.day,
            e.description,
            e.category,
            labels[e.kind],
          ].join(" "),
        )),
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
      Add transaction
    </Button>
  );
  const splitBill = (
    <Button variant="outline" onClick={() => create("expense")}>
      <ReceiptText />
      Split bill
    </Button>
  );
  const directory = (
    <Directory
      home={home}
      people={people}
      filter={filter}
      list={list}
      totalContacts={d.contacts.length}
      base={base}
      hidden={hidden}
      balance={balance}
      money={money}
      sign={sign}
      status={status}
    />
  );
  const timeline = (
    <Timeline
      home={home}
      contact={contact}
      base={base}
      archived={archived}
      transactions={transactions}
      allEntries={entries}
      byId={byId}
      running={running}
      hidden={hidden}
      busy={busy}
      money={money}
      sign={sign}
      status={status}
      date={date}
      onToggleArchive={() => showArchive(!archived)}
      onOpenEntry={(e) =>
        open(
          e.expense_id
            ? { type: "expense", id: e.expense_id }
            : { type: "transaction", id: e.id },
        )
      }
      onAction={(e, remove) => void swipe(e, remove)}
    />
  );
  return (
    <div
      data-motion={motion ? "reduced" : "system"}
      data-theme={theme}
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
            {(home || people || activity || expenses) && (
              <button
                aria-label={hidden ? "Show amounts" : "Hide amounts"}
                aria-pressed={hidden}
                onClick={() => hide(!hidden)}
              >
                {hidden ? <EyeOff /> : <Eye />}
              </button>
            )}
            <Link
              className="bell"
              aria-current={page === "notifications" ? "page" : undefined}
              aria-label={unread + " unread notifications"}
              href={base + "notifications"}
            >
              <Bell />
              {unread > 0 && <b>{unread}</b>}
            </Link>
            <Link
              href={base + "settings"}
              aria-current={settings ? "page" : undefined}
              aria-label="App settings"
            >
              <Settings />
            </Link>
            <Link href={base + "profile"} aria-label="Profile">
              <Avatar user={profile} />
            </Link>
          </div>
        </div>
      </header>
      <main className="wrap page-body" key={route} aria-label={page}>
        {(d.offline || !online) && (
          <div className="offline-banner" role="status">
            <WifiOff size={16} />
            {d.offline
              ? "Offline · Showing saved ledger" +
                (d.cached_at
                  ? " from " + new Date(d.cached_at).toLocaleString()
                  : "") +
                ". New transactions can be saved as drafts."
              : "You’re offline. Save new transactions as drafts and post when connected."}
          </div>
        )}
        <Drafts
          data={d}
          online={online && !d.offline}
          money={money}
          refresh={refresh}
        />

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
                        ? "Search and manage your transactions."
                        : people
                          ? "Find a contact or open a ledger."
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
            {(contact || (activity && !!active.length)) && addEntry}
            {contact && !contact.archived && splitBill}
            {(activity || expenses) && !active.length && addPerson}
            {!!active.length && (activity || expenses || home) && splitBill}
          </div>
        </div>
        {error && <p role="alert">{error}</p>}
        {(home || contact) && (
          <Summary
            contact={contact}
            youOwe={youOwe}
            theyOwe={theyOwe}
            owe={owe}
            due={due}
            toSend={toSend}
            net={n}
            hidden={hidden}
            money={money}
            sign={sign}
            payableCount={[...balances.values()].filter((v) => v < 0).length}
            receivableCount={[...balances.values()].filter((v) => v > 0).length}
            onCenterAction={() => {
              if (!contact) return;
              if (n > 0 && !contact.linked_user_id) {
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
        {page === "notifications" && (
          <Inbox
            d={d}
            refresh={refresh}
            pay={(person, requested) =>
              open({ type: "settle", person, requested })
            }
          />
        )}
        {page === "notifications" &&
          d.friendships?.some((f) => !f.accepted) && (
            <Link className="row" href="/profile">
              <UserRoundPlus />
              Manage friend requests in Profile
              <ChevronRight />
            </Link>
          )}
        {account && (
          <section className="panel profile-card">
            <div className="row">
              <Avatar user={profile} />
              <div className="grow">
                <strong className="profile-name">{profile.name}</strong>
                <small>
                  {d.username && d.username + "@yarapay · "}
                  {profile.currency}
                </small>
              </div>
            </div>
            <div className="profile-actions">
              <Button variant="outline" onClick={() => create("profile")}>
                <Pencil size={16} /> Edit profile
              </Button>
              <PhotoPicker
                removable={!!profile.avatar}
                onPhoto={async (avatar) => {
                  await save("profiles", "update", "", {
                    avatar: avatar || null,
                  });
                  await refresh();
                  notify(
                    avatar ? "Profile photo updated" : "Profile photo removed",
                  );
                }}
              />
            </div>
            <Link className="row" href={base + "settings"}>
              <Settings />
              App settings
              <ChevronRight className="row-chevron" />
            </Link>
          </section>
        )}
        {account && (
          <FriendQR
            username={d.username}
            profile={profile}
            refresh={refresh}
            addContact={addPerson}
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
        {account && (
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
                type={inDirectory ? "search" : "text"}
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
        {contact && (
          <ContactActions
            key={contact.id}
            person={contact}
            data={d}
            refresh={refresh}
          />
        )}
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
                  {hidden ? "••••" : money(b.amount)}
                </button>
              ))}
          </section>
        )}
        {settings && (
          <div className="settings-stack">
            <Preferences theme={theme} preview={preview} onTheme={onTheme} />
            <DeviceSettings
              motion={motion}
              privacy={privacy}
              toggleMotion={setMotion}
              togglePrivacy={(next) => {
                setPrivacy(next);
                hide(next);
              }}
            />
            <section className="panel">
              <Link className="row" href="/profile">
                <Avatar user={profile} />
                <span className="grow">
                  {profile.name}
                  <small>Manage profile</small>
                </span>
              </Link>
              <Install />
              <DeleteAccount />
              <button
                className="row sign-out"
                disabled={signingOut}
                onClick={async () => {
                  const drafts =
                    profile.owner_id && draftsFor(profile.owner_id).length;
                  if (
                    !window.confirm(
                      drafts
                        ? "Sign out and erase unposted drafts on this device?"
                        : "Sign out of YaraPay on this device?",
                    )
                  )
                    return;
                  setSigningOut(true);
                  try {
                    await disablePush().catch(() => undefined);
                    const { error } = await db!.auth.signOut({
                      scope: "local",
                    });
                    if (error) throw error;
                    // The SIGNED_OUT listener clears local data and routes to login.
                  } catch (err) {
                    fail((err as Error).message);
                    setSigningOut(false);
                  }
                }}
              >
                <LogOut />
                {signingOut ? "Signing out…" : "Sign out"}
              </button>
            </section>
          </div>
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
              ? openScreen("/profile")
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

            d={{ ...d, profile: { ...profile, theme } }}
            money={money}
            close={() => open(null)}
            done={() => {
              if (mode.type === "profile") notify("Profile updated");
              if (mode.type === "contact" && !mode.id)
                notify("Contact added to People");
              open(null);
              void refresh().catch((err) => fail(err.message));
            }}
          />
        )
      )}
    </div>
  );
}
