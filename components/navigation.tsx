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
    let origin: number | null = null,
      dragging = false;
    bar.addEventListener(
      "pointerdown",
      (event) => {
        if (
          !event.isPrimary ||
          event.button !== 0 ||
          !(event.target as Element).closest("a")
        )
          return;
        origin = event.clientX;
      },
      options,
    );
    bar.addEventListener(
      "pointermove",
      (event) => {
        if (origin === null || !event.isPrimary) return;
        if (!dragging && Math.abs(event.clientX - origin) < 9) return;
        dragging = true;
        bar.setPointerCapture(event.pointerId);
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
      origin = null;
      if (!dragging) return;
      dragging = false;
      pill.classList.remove("dragging");
      const link = document
        .elementFromPoint(event.clientX, event.clientY)
        ?.closest("a");
      if (
        event.type === "pointerup" &&
        link &&
        bar.contains(link) &&
        !link.hasAttribute("aria-current")
      )
        link.click();
      else move();
    }
    bar.addEventListener("pointerup", release, options);
    bar.addEventListener("pointercancel", release, options);
    bar.addEventListener("lostpointercapture", release, options);
    bar.addEventListener("pointerleave", () => {
      if (!dragging) origin = null;
    }, options);
    bar.addEventListener("dragstart", (e) => e.preventDefault(), options);
    return () => {
      observer.disconnect();
      controller.abort();
      pill.classList.remove("dragging");
    };
  }, [route]);
  return <span className="slider" ref={ref} aria-hidden="true" />;
}
