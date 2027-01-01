"use client";
import { usePathname } from "next/navigation";
import App from "./app";
export function Router() {
  const path = usePathname().split("/").filter(Boolean);
  const demo = path[0] === "demo";
  const [name, id] = demo ? path.slice(1) : path;
  const page = name ?? (demo ? "overview" : "");
  const scope = demo
    ? "demo"
    : ["", "register", "login", "recover", "reset", "onboarding"].includes(page)
      ? "auth-" + page
      : "account";
  return <App key={scope} demo={demo} page={page} id={id} />;
}
