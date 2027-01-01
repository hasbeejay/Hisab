// Offline validation only. Never print values or contact a hosting account.
import { setVapidDetails } from "web-push";
const e = process.env;
const required = [
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
  "SUPABASE_SERVICE_ROLE_KEY",
  "NEXT_PUBLIC_VAPID_PUBLIC_KEY",
  "VAPID_PRIVATE_KEY",
  "VAPID_SUBJECT",
  "PUSH_WEBHOOK_SECRET",
];
const errors = required
  .filter((k) => !e[k]?.trim())
  .map((k) => k + " is missing");
if (
  !/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(
    e.NEXT_PUBLIC_SUPABASE_URL ?? "",
  )
)
  errors.push("Expected a hosted HTTPS Supabase URL");
if (!e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.startsWith("sb_publishable_"))
  errors.push("Use a Supabase publishable key for the browser");
if ((e.PUSH_WEBHOOK_SECRET?.length ?? 0) < 32)
  errors.push("Use a random webhook secret of at least 32 characters");
for (const [k, value] of Object.entries(e)) {
  if (
    k.startsWith("NEXT_PUBLIC_") &&
    value &&
    [
      e.SUPABASE_SERVICE_ROLE_KEY,
      e.VAPID_PRIVATE_KEY,
      e.PUSH_WEBHOOK_SECRET,
    ].includes(value)
  )
    errors.push("Private credential exposed by " + k);
}
try {
  setVapidDetails(
    e.VAPID_SUBJECT,
    e.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
    e.VAPID_PRIVATE_KEY,
  );
} catch {
  errors.push("Invalid VAPID subject or keys");
}
if (errors.length) {
  console.error(errors.join("\n"));
  process.exitCode = 1;
} else
  console.log(
    "Production configuration passed local checks. No deployment performed.",
  );
