"use client";
import { useEffect, useState } from "react";

// The root layout persists across tabs. Retire the splash once the first
// screen is ready, without delaying the underlying page or ledger request.
export function Launch() {
  const [done, finish] = useState(false);
  useEffect(() => {
    let reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    try {
      reduced ||= localStorage.getItem("yarapay-reduce-motion") === "1";
    } catch {
      /* private browsing */
    }
    const el = document.getElementById("launch");
    if (reduced) el?.setAttribute("data-still", "");
    let timer: number | undefined;
    function ready() {
      if (!document.querySelector(".auth, .shell, dialog")) return;
      observer.disconnect();
      const remaining = Math.max(0, 800 - performance.now());
      timer = window.setTimeout(
        () => {
          if (reduced) finish(true);
          else {
            el?.setAttribute("data-ready", "");
            timer = window.setTimeout(() => finish(true), 210);
          }
        },
        reduced ? 0 : remaining,
      );
    }
    const observer = new MutationObserver(ready);
    observer.observe(document.body, { childList: true, subtree: true });
    ready();
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, []);
  if (done) return null;
  return (
    <div
      id="launch"
      className="launch"
      role="status"
      aria-label="Opening YaraPay"
    >
      <div className="launch-lockup">
        <svg viewBox="0 0 100 100" width="100" height="100" aria-hidden="true">
          <g fill="#f19a91">
            <circle cx="31" cy="27" r="8" />
            <path d="M18 40h11c12 0 17 7 23 17l5 9-12 8-8-13C31 52 18 52 18 40Z" />
          </g>
          <g fill="#ffc29d">
            <circle cx="69" cy="27" r="8" />
            <path d="M82 40H71c-12 0-17 7-23 17L34 81h11c8 0 11-5 15-12l5-9c5-9 17-9 17-20Z" />
          </g>
        </svg>
        <strong>
          Yara<span>Pay</span>
        </strong>
        <div className="launch-line" aria-hidden="true" />
      </div>
    </div>
  );
}
