"use client";
import { usePathname } from "next/navigation";
import App from "./app";
export function Router() {
  const [page = "", id] = usePathname().split("/").filter(Boolean);
  const scope = [
    "",
    "register",
    "login",
    "recover",
    "reset",
    "onboarding",
  ].includes(page)
    ? "auth-" + page
    : "account";
  return <App key={scope} page={page} id={id} />;
}
