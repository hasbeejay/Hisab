import { db } from "./data";

const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
export type PushState =
  "unknown" | "loading" | "unsupported" | "blocked" | "off" | "on";

function supported() {
  return (
    typeof window !== "undefined" &&
    !!vapidKey &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

function keyBytes(value: string) {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

async function registration() {
  const existing = await navigator.serviceWorker.getRegistration();
  if (existing) return existing;
  if (process.env.NODE_ENV === "production")
    return navigator.serviceWorker.register("/sw.js");
  return null;
}

export async function pushStatus(): Promise<PushState> {
  if (!supported()) return "unsupported";
  if (Notification.permission === "denied") return "blocked";
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (!db || !sub || Notification.permission !== "granted") return "off";
    // Browser permission survives account changes and failed registrations.
    // Only the current owner's subscriptions are visible through RLS.
    const { data, error } = await db
      .from("push_subscriptions")
      .select("id")
      .eq("endpoint", sub.endpoint)
      .maybeSingle();
    if (error) return "unknown";
    return data ? "on" : "off";
  } catch {
    return "unsupported";
  }
}

export async function enablePush() {
  if (!db || !vapidKey)
    throw Error("Push notifications are not configured for this app.");
  if (!supported())
    throw Error("This browser cannot receive push notifications.");
  const permission = await Notification.requestPermission();
  if (permission !== "granted")
    throw Error(
      permission === "denied"
        ? "Notifications are blocked. Allow them in your browser or system settings."
        : "Notification permission was not granted.",
    );
  const reg = await registration();
  if (!reg)
    throw Error(
      "Push notifications need the production app. Try again from the installed app.",
    );
  const existing = await reg.pushManager.getSubscription();
  const sub =
    existing ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: keyBytes(vapidKey),
    }));
  const { data: auth } = await db.auth.getUser();
  if (!auth.user) throw Error("Sign in to enable notifications.");
  const json = sub.toJSON();
  if (!json.keys?.p256dh || !json.keys?.auth)
    throw Error("This device did not return a usable push subscription.");
  const { error } = await db.rpc("register_push", {
    p_endpoint: sub.endpoint,
    p_p256dh: json.keys.p256dh,
    p_auth: json.keys.auth,
    p_agent: navigator.userAgent,
  });
  if (error) throw Error(error.message);
}

export async function disablePush() {
  if (
    !db ||
    typeof navigator === "undefined" ||
    !("serviceWorker" in navigator)
  )
    return;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await db
    .from("push_subscriptions")
    .delete()
    .eq("endpoint", sub.endpoint)
    .then(
      () => undefined,
      () => undefined,
    );
  await sub.unsubscribe();
}

export async function sendTestPush() {
  if (!db) throw Error("Sign in to test notifications.");
  const { data } = await db.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw Error("Sign in to test notifications.");
  const response = await fetch("/api/push/test", {
    method: "POST",
    headers: { Authorization: "Bearer " + token },
  });
  const result = (await response.json().catch(() => ({}))) as {
    error?: string;
  };
  if (!response.ok)
    throw Error(result.error ?? "Could not send a test notification.");
}
