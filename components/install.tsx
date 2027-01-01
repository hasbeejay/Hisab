"use client";
import { useEffect, useRef, useState } from "react";
import { Download, Share, EllipsisVertical, X } from "lucide-react";
import { Button } from "./ui/button";
type InstallPrompt = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};
// Capture the one-shot Chromium prompt even if Settings has not mounted yet.
let deferred: InstallPrompt | null = null;
let installedThisSession = false;
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferred = event as InstallPrompt;
  });
  window.addEventListener("appinstalled", () => {
    installedThisSession = true;
    deferred = null;
  });
}
export function Install({ compact = false }: { compact?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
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
        installedThisSession ||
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
    const installed = () => {
      dialog.current?.close();
      set("installed");
      deferred = null;
    };
    detect();
    standalone.addEventListener("change", detect);
    window.addEventListener("appinstalled", installed);
    return () => {
      standalone.removeEventListener("change", detect);
      window.removeEventListener("appinstalled", installed);
    };
  }, []);
  if (platform === "installed") return null;
  async function install() {
    const request = deferred;
    if (request) {
      deferred = null;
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
        Install YaraPay
      </button>
      <dialog ref={dialog} className="install-guide" aria-label="Install YaraPay">
        <div className="heading">
          <h2>Add YaraPay to Home Screen</h2>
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
          Launch YaraPay from the new icon. Sign in if prompted. Offline drafts
          stay on this device until you reconnect and post them.
        </p>
      </dialog>
    </>
  );
}
