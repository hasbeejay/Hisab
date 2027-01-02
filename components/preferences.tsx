import { version } from "../package.json";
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
  refresh,
}: {
  profile: Profile;

  refresh: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false),
    [error, fail] = useState("");
  const [push, setPush] = useState<PushState>("loading");
  const [pushBusy, setPushBusy] = useState(false);
  const [pushNote, setPushNote] = useState("");
  const [pushError, setPushError] = useState("");
  useEffect(() => {
    let active = true;
    function check() {
      if (document.hidden) return;
      void pushStatus()
        .then((state) => {
          if (active) setPush(state);
        })
        .catch(() => {
          if (active) setPush("unsupported");
        });
    }
    check();
    document.addEventListener("visibilitychange", check);
    window.addEventListener("online", check);
    return () => {
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("online", check);
      active = false;
    };
  }, []);

  async function update(change: { theme?: string; font?: string }) {
    if (busy) return;
    setBusy(true);
    fail("");
    try {
      await save("profiles", "update", "", change);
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
      if (push === "unknown") {
        setPush(await pushStatus());
        return;
      }
      const enabling = push !== "on";
      if (enabling) await enablePush();
      else await disablePush();
      const next = await pushStatus();
      setPush(next);
      if (next !== (enabling ? "on" : "off")) {
        setPushError(
          "Couldn’t verify the change. Check your connection and try again.",
        );
      } else {
        setPushNote(
          enabling
            ? "Push notifications are on for this device."
            : "Push notifications are off for this device.",
        );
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
    push === "unknown"
      ? "Could not check this device. Reconnect and try again."
      : push === "unsupported"
        ? "Push notifications need the installed YaraPay app on a supported phone or browser."
        : push === "blocked"
          ? "Notifications are blocked. Allow them for YaraPay in your browser or system settings, then try again."
          : push === "on"
            ? "This device receives alerts about requests, payments and shared bills even when YaraPay is closed."
            : "Get notified about requests and payments even when YaraPay isn’t open. On iPhone, add YaraPay to your Home Screen first.";
  return (
    <>
      <section className="panel">
        <h2>Appearance</h2>
        <div className="row preference">
          <strong>Theme</strong>
          <div className="segments" role="group" aria-label="Theme">
            {(["light", "dark"] as const).map((t) => (
              <button
                key={t}
                disabled={busy || profile.theme === t}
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
        {error && <p role="alert">{error}</p>}
      </section>
      <section className="panel">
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
                : push === "unknown"
                  ? "Retry"
                  : push === "blocked"
                    ? "Blocked"
                    : push === "unsupported"
                      ? "Unavailable"
                      : push === "on"
                        ? "Turn off"
                        : "Enable"}
          </Button>
        </div>
        <p className="push-hint">
          {push === "loading" ? "Checking notification access…" : pushHint}
        </p>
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
          <p className="push-msg" role={pushError ? "alert" : "status"}>
            {pushError || pushNote}
          </p>
        )}
      </section>
      <details className="about">
        <summary>
          <Info />
          About YaraPay <span className="version">v1.5</span>
        </summary>
        <h2>Every rupee accounted for.</h2>
        <p>
          Track loans, shared bills and repayments. YaraPay records what you
          paid and received. It never moves money.
        </p>
        <p>
          Manual contacts stay private. With connected friends, new entries,
          edits, repayments and deletions sync across both accounts. Shared
          details include dates, amounts and notes.
        </p>
        <p>Green means you’re owed money. Red means you owe money.</p>
        <div className="developer-credit">
          <div>
            <small>YaraPay · Version {version}</small>
            <strong>Developed by hasbeejay</strong>
          </div>
          <a
            href="https://github.com/hasbeejay"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="hasbeejay on GitHub"
            title="GitHub"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
              <path d="M12 .5a12 12 0 0 0-3.8 23.38c.6.11.82-.26.82-.58v-2.23c-3.34.72-4.04-1.42-4.04-1.42-.55-1.39-1.34-1.76-1.34-1.76-1.09-.75.08-.73.08-.73 1.21.08 1.84 1.24 1.84 1.24 1.07 1.84 2.81 1.31 3.5 1 .11-.78.42-1.31.76-1.61-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.12-.3-.54-1.53.12-3.18 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.29-1.55 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.77.84 1.24 1.91 1.24 3.22 0 4.61-2.81 5.62-5.48 5.92.43.38.81 1.1.81 2.22v3.3c0 .32.22.7.82.58A12 12 0 0 0 12 .5Z" />
            </svg>
          </a>
          <a
            href="https://www.linkedin.com/in/hasbeejay/"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="hasbeejay on LinkedIn"
            title="LinkedIn"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
              <path
                fillRule="evenodd"
                d="M3 1h18a2 2 0 0 1 2 2v18a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2ZM4.4 9h3.2v10.5H4.4ZM6 4a1.85 1.85 0 1 0 0 3.7A1.85 1.85 0 0 0 6 4Zm4 5v10.5h3.2v-5.2c0-1.5.28-2.74 2.04-2.74 1.74 0 1.77 1.57 1.77 2.84v5.1h3.2v-5.76c0-2.83-.61-5-3.92-5-1.58 0-2.64.87-3.07 1.69h-.05V9Z"
              />
            </svg>
          </a>
        </div>
      </details>
    </>
  );
}
