import { useEffect, useState } from "react";
import { BellRing, Info, Moon, Send, Sun, Type } from "lucide-react";
import { save, type Profile } from "../lib/data";
import {
  disablePush,
  enablePush,
  pushStatus,
  sendTestPush,
  type PushState,
} from "../lib/push";
import { Button } from "./ui/button";

export function Preferences({
  profile,
  demo,
  refresh,
}: {
  profile: Profile;
  demo: boolean;
  refresh: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false),
    [error, fail] = useState("");
  const [push, setPush] = useState<PushState>("loading");
  const [pushBusy, setPushBusy] = useState(false);
  const [pushNote, setPushNote] = useState("");
  const [pushError, setPushError] = useState("");
  useEffect(() => {
    if (demo) return;
    let active = true;
    pushStatus()
      .then((state) => {
        if (active) setPush(state);
      })
      .catch(() => {
        if (active) setPush("unsupported");
      });
    return () => {
      active = false;
    };
  }, [demo]);

  async function update(change: { theme?: string; font?: string }) {
    if (busy) return;
    setBusy(true);
    fail("");
    try {
      await save(demo, "profiles", "update", "", change);
      await refresh();
    } catch (err) {
      fail((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function togglePush() {
    if (pushBusy) return;
    setPushBusy(true);
    setPushNote("");
    setPushError("");
    try {
      if (push === "on") {
        await disablePush();
        setPush(await pushStatus());
        setPushNote("Push notifications are off for this device.");
      } else {
        await enablePush();
        setPush(await pushStatus());
        setPushNote("Push notifications are on for this device.");
      }
    } catch (err) {
      setPushError((err as Error).message);
      setPush(await pushStatus().catch(() => "unsupported" as const));
    } finally {
      setPushBusy(false);
    }
  }

  async function testPush() {
    if (pushBusy) return;
    setPushBusy(true);
    setPushNote("");
    setPushError("");
    try {
      await sendTestPush();
      setPushNote("Test notification sent. Check your device.");
    } catch (err) {
      setPushError((err as Error).message);
    } finally {
      setPushBusy(false);
    }
  }

  const pushHint =
    push === "unsupported"
      ? "Push notifications need the installed Hisab app on a supported phone or browser."
      : push === "blocked"
        ? "Notifications are blocked. Allow them for Hisab in your browser or system settings, then try again."
        : push === "on"
          ? "This device receives alerts about requests, payments and shared bills even when Hisab is closed."
          : "Get notified about requests and payments even when Hisab isn’t open. On iPhone, add Hisab to your Home Screen first.";
  return (
    <>
      <div className="row preference">
        <strong>Theme</strong>
        <div className="segments" role="group" aria-label="Theme">
          {(["light", "dark"] as const).map((t) => (
            <button
              key={t}
              disabled={busy}
              aria-pressed={profile.theme === t}
              onClick={() => update({ theme: t })}
            >
              {t === "light" ? (
                <>
                  <Sun />
                  Light
                </>
              ) : (
                <>
                  <Moon />
                  Dark
                </>
              )}
            </button>
          ))}
        </div>
      </div>
      <label className="row preference">
        <strong>
          <Type />
          Font
        </strong>
        <select
          disabled={busy}
          value={profile.font ?? "system"}
          onChange={(e) => update({ font: e.target.value })}
        >
          <option value="system">System</option>
          <option value="rounded">Nunito · Rounded</option>
          <option value="serif">Classic serif</option>
        </select>
      </label>
      {!demo && (
        <>
          <div className="row preference">
            <strong>
              <BellRing />
              Push notifications
            </strong>
            <Button
              className="push-toggle"
              variant="outline"
              type="button"
              disabled={
                pushBusy ||
                push === "loading" ||
                push === "unsupported" ||
                push === "blocked"
              }
              onClick={togglePush}
            >
              {pushBusy
                ? "Working…"
                : push === "loading"
                  ? "Checking…"
                  : push === "on"
                    ? "Turn off"
                    : "Enable"}
            </Button>
          </div>
          <p className="push-hint">{pushHint}</p>
          {push === "on" && (
            <div className="row preference">
              <strong>
                <Send />
                Test notification
              </strong>
              <Button
                variant="ghost"
                type="button"
                disabled={pushBusy}
                onClick={testPush}
              >
                Send test
              </Button>
            </div>
          )}
          {(pushNote || pushError) && (
            <p
              className="push-msg"
              role={pushError ? "alert" : "status"}
            >
              {pushError || pushNote}
            </p>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <details className="about">
        <summary>
          <Info />
          About Hisab
        </summary>
        <h2>Every rupee accounted for.</h2>
        <p>
          Track loans, shared bills and repayments. Hisab records what you paid
          and received. It never moves money.
        </p>
        <p>
          Manual contacts stay private. With connected friends, new entries,
          edits, repayments and deletions sync across both accounts. Shared
          details include dates, amounts and notes.
        </p>
        <p>Green means you’re owed money. Red means you owe money.</p>
      </details>
    </>
  );
}
