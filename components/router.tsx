"use client";
import { usePathname } from "next/navigation";
import App from "./app";
import dynamic from "next/dynamic";
const Admin = dynamic(() => import("./admin"));
export function Router() {
  const [page = "", id] = usePathname().split("/").filter(Boolean);
  if (page === "yara-admin") return <Admin />;
  const scope = ["", "register", "login", "onboarding"].includes(page)
    ? "auth-" + page
    : "account";
  return <App key={scope} page={page} id={id} />;
}
