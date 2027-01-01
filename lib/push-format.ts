export type PushSubject = {
  id?: string;
  actor_name?: string | null;
  event?: string | null;
  amount?: number | string | null;
  currency?: string | null;
  details?: {
    note?: string | null;
    bank?: string | null;
    type?: string | null;
  } | null;
};

export type PushPayload = {
  title: string;
  body: string;
  url: string;
  tag: string;
};

export function formatMinor(amount: number, currency?: string | null) {
  const whole = Math.floor(Math.abs(amount) / 100);
  const cents = String(Math.abs(amount) % 100).padStart(2, "0");
  const grouped = String(whole).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const prefix = currency === "PKR" || !currency ? "Rs. " : currency + " ";
  return prefix + (cents === "00" ? grouped : grouped + "." + cents);
}

export function pushMessage(notification: PushSubject): PushPayload {
  const actor = (notification.actor_name ?? "YaraPay").trim() || "YaraPay";
  const event = (notification.event ?? "").trim() || "sent an update";
  const amount =
    notification.amount !== null &&
    notification.amount !== undefined &&
    notification.amount !== ""
      ? formatMinor(Number(notification.amount), notification.currency)
      : "";
  const note = notification.details?.note?.trim();
  const extra = [amount, note ? "“" + note + "”" : ""]
    .filter(Boolean)
    .join(" · ");
  return {
    title: (actor + " " + event).slice(0, 90),
    body: (extra || "Open YaraPay to see your updated ledger.").slice(0, 220),
    url: "/notifications",
    tag: notification.id ?? "hisab",
  };
}

export function allowedPushEndpoint(value: string) {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      !url.port &&
      !url.username &&
      !url.password &&
      ([
        "fcm.googleapis.com",
        "updates.push.services.mozilla.com",
        "web.push.apple.com",
      ].includes(url.hostname) ||
        url.hostname.endsWith(".push.apple.com") ||
        url.hostname.endsWith(".notify.windows.com"))
    );
  } catch {
    return false;
  }
}
