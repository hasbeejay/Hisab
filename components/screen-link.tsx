"use client";

import Link from "next/link";
import type { ComponentProps } from "react";

// The catch-all page has no server content. The mounted Router reads
// usePathname, so a History API change is enough to switch screens.
export function openScreen(path: string) {
  if (window.location.pathname !== path)
    window.history.pushState(null, "", path);
  window.scrollTo({ top: 0, behavior: "instant" });
}

export default function ScreenLink({
  href,
  ...props
}: Omit<ComponentProps<"a">, "href"> & { href: string }) {
  return (
    <Link
      {...props}
      href={href}
      prefetch={false}
      onNavigate={(event) => {
        event.preventDefault();
        openScreen(href);
      }}
    />
  );
}
