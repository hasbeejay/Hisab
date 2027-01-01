import { useState } from "react";
import { Info, Moon, Sun, Type } from "lucide-react";
import { save, type Profile } from "../lib/data";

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
