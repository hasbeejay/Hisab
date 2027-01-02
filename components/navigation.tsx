"use client";
import { useLayoutEffect, useRef } from "react";
import {
  LayoutDashboard,
  UsersRound,
  ArrowLeftRight,
  ReceiptText,
  UserRound,
} from "lucide-react";

export const navigation = [
  ["overview", "Overview", LayoutDashboard],
  ["people", "People", UsersRound],
  ["transactions", "Transactions", ArrowLeftRight],
  ["expenses", "Expenses", ReceiptText],
  ["profile", "Profile", UserRound],
] as const;

export function Slider({ route }: { route: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const pill = ref.current!,
      bar = pill.parentElement!;
    function move() {
      const target = bar.querySelector<HTMLElement>('[aria-current="page"]');
      pill.style.opacity = target ? "1" : "0";
      if (!target) return;
      pill.style.width = target.offsetWidth + "px";
      pill.style.height = target.offsetHeight + "px";
      pill.style.transform =
        "translate3d(" + target.offsetLeft + "px," + target.offsetTop + "px,0)";
    }
    move();
    const observer = new ResizeObserver(move);
    observer.observe(bar);
    bar.querySelectorAll("a").forEach((link) => observer.observe(link));
    const controller = new AbortController(),
      options = { signal: controller.signal };
    let pointer: number | null = null,
      origin = 0,
      startY = 0,
      dragging = false;
    bar.addEventListener(
      "pointerdown",
      (event) => {
        if (!event.isPrimary || event.button !== 0 || pointer !== null) return;
        pointer = event.pointerId;
        origin = event.clientX;
        startY = event.clientY;
        // Capture on the original control to preserve taps and avoid transferring touch capture.
        (
          (event.target as Element).closest("a,button") ?? bar
        ).setPointerCapture(pointer);
      },
      options,
    );
    bar.addEventListener(
      "pointermove",
      (event) => {
        if (pointer !== event.pointerId) return;
        if (!dragging && Math.abs(event.clientX - origin) < 9) return;
        if (
          !dragging &&
          Math.abs(event.clientY - startY) > Math.abs(event.clientX - origin)
        )
          return;
        dragging = true;
        pill.classList.add("dragging");
        pill.style.opacity = "1";
        if (!pill.offsetWidth) {
          const anchor = bar.querySelector("a")!;
          pill.style.width = anchor.offsetWidth + "px";
          pill.style.height = anchor.offsetHeight + "px";
        }
        const x = Math.min(
          bar.clientWidth - pill.offsetWidth,
          Math.max(
            0,
            event.clientX -
              bar.getBoundingClientRect().left -
              pill.offsetWidth / 2,
          ),
        );
        pill.style.transform =
          "translate3d(" +
          x +
          "px," +
          (bar.clientHeight - pill.offsetHeight) / 2 +
          "px,0)";
      },
      options,
    );
    function release(event: PointerEvent) {
      if (pointer !== event.pointerId) return;
      pointer = null;
      if (!dragging) return;
      dragging = false;
      pill.classList.remove("dragging");
      move();
      if (event.type !== "pointerup") return;
      // Ignore the implicit click browsers dispatch after a touch drag.
      const suppress = (click: MouseEvent) => {
        if (click.detail === 0) return;
        click.preventDefault();
        click.stopImmediatePropagation();
      };
      bar.addEventListener("click", suppress, true);
      setTimeout(() => bar.removeEventListener("click", suppress, true), 350);
      bar.addEventListener(
        "pointerdown",
        () => bar.removeEventListener("click", suppress, true),
        { once: true },
      );
      const links = Array.from(bar.querySelectorAll("a"));
      if (
        !links.length ||
        Math.abs(event.clientY - startY) > bar.clientHeight * 1.5
      )
        return;
      const distance = (link: HTMLAnchorElement) => {
        const box = link.getBoundingClientRect();
        return Math.abs(event.clientX - box.left - box.width / 2);
      };
      let target = links.reduce((a, b) => (distance(a) <= distance(b) ? a : b));
      const dx = event.clientX - origin;
      if (target.hasAttribute("aria-current") && Math.abs(dx) > 28) {
        target = links[links.indexOf(target) + Math.sign(dx)] ?? target;
      }
      if (!target.hasAttribute("aria-current")) target.click();
    }
    bar.addEventListener("pointerup", release, options);
    bar.addEventListener("pointercancel", release, options);
    bar.addEventListener("lostpointercapture", release, options);
    bar.addEventListener("dragstart", (e) => e.preventDefault(), options);
    return () => {
      observer.disconnect();
      controller.abort();
      pill.classList.remove("dragging");
    };
  }, [route]);
  return <span className="slider" ref={ref} aria-hidden="true" />;
}
