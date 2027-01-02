import { useState } from "react";
import {
  BellRing,
  Users,
  ReceiptText,
  Trash2,
  CalendarClock,
} from "lucide-react";
import { Brand } from "./auth";
import { Button } from "./ui/button";
import { db, clearOfflineCache, type AccountState } from "../lib/data";
import { enablePush } from "../lib/push";

async function change(operation: string) {
  const { error } = await db!.rpc("change_account", { operation });
  if (error) throw Error(error.message);
}
async function leave() {
  clearOfflineCache();
  const { error } = await db!.auth.signOut({ scope: "local" });
  if (error) throw Error(error.message);
  location.replace("/login");
}
function useAction() {
  const [busy, setBusy] = useState(false),
    [error, fail] = useState("");
  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    fail("");
    try {
      await work();
    } catch (e) {
      fail((e as Error).message);
      setBusy(false);
    }
  }
  return { run, busy, alert: error && <p role="alert">{error}</p> };
}
export function DeleteAccount() {
  const [open, show] = useState(false),
    [word, type] = useState("");
  const { run, busy, alert } = useAction();
  return open ? (
    <div className="delete-confirm">
      <h3>Delete your account?</h3>
      <p>
        We’ll sign you out and archive your account for 7 days. Sign in during
        that time to keep it. Afterward your profile and ledger are permanently
        deleted. Friends keep their copies of shared entries. Local drafts are
        cleared immediately.
      </p>
      <label>
        Type DELETE to confirm
        <input
          autoComplete="off"
          value={word}
          onChange={(e) => type(e.target.value)}
        />
      </label>
      {alert}
      <Button
        disabled={busy || word !== "DELETE"}
        variant="destructive"
        onClick={() =>
          run(async () => {
            await change("delete");
            await leave();
          })
        }
      >
        Schedule deletion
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
    <button
      className="row"
      style={{ color: "var(--neg)" }}
      onClick={() => show(true)}
    >
      <Trash2 />
      Delete account
    </button>
  );
}
export function AccountGate({ state }: { state: AccountState }) {
  const { run, busy, alert } = useAction();
  const date = state.purge_after && new Date(state.purge_after);
  const [now] = useState(Date.now);
  const pending = date && date.getTime() > now;
  return (
    <main className="auth access">
      <section className="journey">
        <Brand />
        <CalendarClock />
        <h1>
          {date
            ? pending
              ? "Keep your account?"
              : "Deletion in progress"
            : "Account suspended"}
        </h1>
        <p>
          {date
            ? pending
              ? "Your ledger is archived until " +
                date.toLocaleString() +
                ". Keep your account to cancel deletion, or sign out to leave it scheduled."
              : "The seven-day recovery period has ended."
            : "Your ledger is unavailable. Contact YaraPay support for help."}
        </p>
        {alert}
        {pending && (
          <Button
            disabled={busy}
            onClick={() =>
              run(async () => {
                await change("restore");
                location.replace("/overview");
              })
            }
          >
            Keep my account
          </Button>
        )}
        <Button variant="outline" disabled={busy} onClick={() => run(leave)}>
          Sign out
        </Button>
      </section>
    </main>
  );
}
const steps = [
  {
    icon: Users,
    title: "One ledger per friend",
    copy: "Add a private contact in Profile, or scan a friend’s QR to sync entries. Open People to see what each of you owes.",
    sample: "Sara owes you   ·   Rs. 600",
  },
  {
    icon: ReceiptText,
    title: "Split the bill",
    copy: "Tap the centre button to record money sent or received. For a shared bill, choose who paid and divide it equally or by amount.",
    sample: "Rs. 2,400 ÷ 4 friends   ·   Rs. 600 each",
  },
  {
    icon: BellRing,
    title: "Stay in sync",
    copy: "Get alerts for shared transactions, payment requests and settlements, even when YaraPay is closed.",
    sample: "Sara recorded a repayment   ·   Rs. 600",
  },
];
function key(owner: string) {
  return "yarapay-alert-choice:" + owner;
}
export function offerPush(owner: string) {
  try {
    return (
      "PushManager" in window &&
      "Notification" in window &&
      Notification.permission === "default" &&
      !!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY &&
      !localStorage.getItem(key(owner))
    );
  } catch {
    return false;
  }
}
export function Welcome({
  theme,
  owner,
  tour,
}: {
  theme: string;
  owner: string;
  tour: boolean;
}) {
  const [index, go] = useState(tour ? 0 : 2);
  const { run, busy, alert } = useAction();
  const { icon: Icon, title, copy, sample } = steps[index],
    last = index === 2;
  const available =
    typeof window !== "undefined" &&
    "PushManager" in window &&
    "Notification" in window &&
    !!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  function finish(push: boolean) {
    return run(async () => {
      if (push) await enablePush();
      if (available)
        try {
          localStorage.setItem(key(owner), "1");
        } catch {
          /* Storage is optional. */
        }
      if (tour) await change("tour");
      location.replace("/overview");
    });
  }
  return (
    <main className="auth access" data-theme={theme}>
      <section className="journey">
        <Brand />
        <div key={index} aria-live="polite">
          <div className="preview">
            <Icon size={40} />
            <small>Example {tour && `· ${index + 1} of 3`}</small>
            <strong>{sample}</strong>
          </div>
          <h1>{title}</h1>
          <p>{copy}</p>
        </div>
        {last && !available && (
          <p>
            Install YaraPay on your Home Screen, then enable alerts in Settings
            on a supported device.
          </p>
        )}
        {alert}
        <Button
          disabled={busy}
          onClick={() => (last ? finish(available) : go(index + 1))}
        >
          {last ? (available ? "Allow notifications" : "Open YaraPay") : "Next"}
        </Button>
        {(!last || available) && (
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => (last ? finish(false) : go(2))}
          >
            {last ? "Maybe later" : "Skip tour"}
          </Button>
        )}
      </section>
    </main>
  );
}
