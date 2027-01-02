import { allowedPushEndpoint } from "./push-format";
import * as webPush from "web-push";
import { createClient } from "@supabase/supabase-js";
import { pushMessage, type PushSubject } from "./push-format";

type PushResult = { sent: number; removed: number; skipped?: string };
type SubscriptionRow = {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
};

function env() {
  return {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    publishable: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    service: process.env.SUPABASE_SERVICE_ROLE_KEY,
    publicVapid: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY,
    privateVapid: process.env.VAPID_PRIVATE_KEY,
    subject: process.env.VAPID_SUBJECT || "mailto:admin@hisab.app",
  };
}

export function pushConfigured() {
  const e = env();
  return !!(
    e.url &&
    e.publishable &&
    e.service &&
    e.publicVapid &&
    e.privateVapid
  );
}

let vapidReady = false;
function admin() {
  const e = env();
  if (!e.url || !e.service)
    throw Error("Push notifications are not configured on the server.");
  return createClient(e.url, e.service, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function sendPushToOwner(
  ownerId: string,
  payload: { title: string; body: string; url: string; tag: string },
): Promise<PushResult> {
  const e = env();
  if (!pushConfigured())
    return { sent: 0, removed: 0, skipped: "Push is not configured." };
  if (!vapidReady) {
    webPush.setVapidDetails(e.subject, e.publicVapid!, e.privateVapid!);
    vapidReady = true;
  }
  const { data, error } = await admin()
    .from("push_subscriptions")
    .select("id,endpoint,p256dh,auth")
    .eq("owner_id", ownerId);
  if (error) throw Error(error.message);
  const rows = (data ?? []) as SubscriptionRow[];
  if (!rows.length)
    return { sent: 0, removed: 0, skipped: "No device subscription." };

  let sent = 0,
    removed = 0;
  for (const row of rows) {
    try {
      // Subscription data is provided by clients. Only contact known browser push services.
      if (!allowedPushEndpoint(row.endpoint)) continue;
      await webPush.sendNotification(
        {
          endpoint: row.endpoint,
          keys: { p256dh: row.p256dh, auth: row.auth },
        },
        JSON.stringify(payload),
        { TTL: 3600, urgency: "high" },
      );
      sent++;
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) {
        await admin().from("push_subscriptions").delete().eq("id", row.id);
        removed++;
      } else {
        console.warn("Push delivery failed", status ?? (err as Error).message);
      }
    }
  }
  return { sent, removed };
}

export async function sendPushForNotification(
  record: PushSubject & { owner_id?: string; seen?: boolean },
): Promise<PushResult> {
  if (!record.owner_id)
    return { sent: 0, removed: 0, skipped: "Missing recipient." };
  if (record.seen) return { sent: 0, removed: 0, skipped: "Already read." };
  return sendPushToOwner(record.owner_id, pushMessage(record));
}

export async function verifyUserToken(token: string) {
  const e = env();
  if (!e.url || !e.publishable) return null;
  const client = createClient(e.url, e.publishable, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) return null;
  const state = await admin()
    .from("account_states")
    .select("status")
    .eq("owner_id", data.user.id)
    .single();
  return state.data?.status === "active" ? data.user : null;
}

export async function sendStoredNotification(id: string) {
  const { data, error } = await admin()
    .from("notifications")
    .select("id,owner_id,actor_name,event,amount,currency,details,seen")
    .eq("id", id)
    .maybeSingle();
  if (error) throw Error("Could not load push notification.");
  if (!data)
    return { sent: 0, removed: 0, skipped: "Notification unavailable." };
  return sendPushForNotification(data);
}
