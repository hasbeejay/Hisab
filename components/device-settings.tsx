import { useState } from "react";
import { EyeOff, MoveHorizontal } from "lucide-react";

export function useDeviceOption(key: string) {
  const [enabled, set] = useState(() => {
    try {
      return localStorage.getItem(key) === "1";
    } catch {
      return false;
    }
  });
  function update(value: boolean) {
    try {
      localStorage.setItem(key, value ? "1" : "0");
    } catch {
      /* Still support session-only controls in restricted browsers. */
    }
    set(value);
  }
  return [enabled, update] as const;
}

export function DeviceSettings({
  motion,
  privacy,
  toggleMotion,
  togglePrivacy,
}: {
  motion: boolean;
  privacy: boolean;
  toggleMotion: (value: boolean) => void;
  togglePrivacy: (value: boolean) => void;
}) {
  return (
    <section className="panel device-settings">
      <h2>On this device</h2>
      <button
        type="button"
        className="row"
        role="switch"
        aria-label="Hide balances on launch"
        aria-checked={privacy}
        onClick={() => togglePrivacy(!privacy)}
      >
        <EyeOff />
        <span className="grow">
          Hide balances on launch
          <small>Use the eye icon to reveal balances.</small>
        </span>
        <span className="switch-track" aria-hidden="true" />
      </button>
      <button
        type="button"
        className="row"
        role="switch"
        aria-label="Reduce motion"
        aria-checked={motion}
        onClick={() => toggleMotion(!motion)}
      >
        <MoveHorizontal />
        <span className="grow">
          Reduce motion<small>System motion preferences also apply.</small>
        </span>
        <span className="switch-track" aria-hidden="true" />
      </button>
    </section>
  );
}
