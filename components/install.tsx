"use client";
import { useEffect, useRef, useState } from "react";
import { Download, Share, EllipsisVertical, X } from "lucide-react";
import { Button } from "./ui/button";
type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};
export function Install({ compact = false }: { compact?: boolean }) {
  const prompt = useRef<InstallPrompt | null>(null),
    dialog = useRef<HTMLDialogElement>(null);
  const [platform, set] = useState<"ios" | "android" | "other" | "installed">(
    "other",
  );
  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)");
    function detect() {
      const ios =
        /iPhone|iPad|iPod/.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      set(
        standalone.matches ||
          (navigator as Navigator & { standalone?: boolean }).standalone
          ? "installed"
          : ios
            ? "ios"
            : /Android/i.test(navigator.userAgent)
              ? "android"
              : "other",
      );
    }
    const ready = (e: Event) => {
      e.preventDefault();
      prompt.current = e as InstallPrompt;
    };
    const installed = () => {
      dialog.current?.close();
      set("installed");
      prompt.current = null;
    };
    detect();
    standalone.addEventListener("change", detect);
    window.addEventListener("beforeinstallprompt", ready);
    window.addEventListener("appinstalled", installed);
    return () => {
      standalone.removeEventListener("change", detect);
      window.removeEventListener("beforeinstallprompt", ready);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);
  if (platform === "installed") return null;
  async function install() {
    const request = prompt.current;
    if (request) {
      prompt.current = null;
      try {
        await request.prompt();
        await request.userChoice;
        return;
      } catch {
        /* Fall back to browser menu instructions. */
      }
    }
    dialog.current?.showModal();
  }
  return (
    <>
      <button className={compact ? "install-link" : "row"} onClick={install}>
        <Download />
        Install Hisab
      </button>
      <dialog ref={dialog} className="install-guide" aria-label="Install Hisab">
        <div className="heading">
          <h2>Add Hisab to Home Screen</h2>
          <Button
            variant="ghost"
            aria-label="Close"
            onClick={() => dialog.current?.close()}
          >
            <X />
          </Button>
        </div>
        {platform !== "android" && (
          <section>
            <h3>
              <Share size={18} /> iPhone or iPad
            </h3>
            <p>
              Open this page in Safari. Tap Share, choose Add to Home Screen,
              turn on Open as Web App if shown, then tap Add.
            </p>
          </section>
        )}
        {platform !== "ios" && (
          <section>
            <h3>
              <EllipsisVertical size={18} /> Android
            </h3>
            <p>
              Open this page in Chrome. Tap the menu, select Add to Home screen,
              then choose Install and confirm.
            </p>
          </section>
        )}
        <p>
          Launch Hisab from the new icon. Sign in if prompted. You’ll need a
          connection to update your ledger.
        </p>
      </dialog>
    </>
  );
}
