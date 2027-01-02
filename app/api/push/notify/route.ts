import { createHmac, timingSafeEqual } from "node:crypto";
import {
  pushConfigured,
  sendStoredNotification,
  sendPushForNotification,
} from "../../../../lib/push-server";
import type { PushSubject } from "../../../../lib/push-format";

export const runtime = "nodejs";

function sameSecret(value: string, expected: string) {
  const a = Buffer.from(value),
    b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const secret = process.env.PUSH_WEBHOOK_SECRET;
  if (!secret || !pushConfigured())
    return Response.json(
      { error: "Push notifications are not configured." },
      { status: 503 },
    );
  const signature = request.headers.get("x-yarapay-signature");
  if (signature) {
    const payload = (await request.json().catch(() => null))?.payload;
    if (
      typeof payload !== "string" ||
      !/^[a-f0-9-]{36}:\d{10}$/.test(payload) ||
      !sameSecret(
        signature,
        createHmac("sha256", secret).update(payload).digest("hex"),
      ) ||
      Math.abs(Date.now() / 1000 - Number(payload.split(":")[1])) > 120
    )
      return Response.json({ error: "Unauthorized." }, { status: 401 });
    return Response.json(await sendStoredNotification(payload.split(":")[0]));
  }
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!sameSecret(token, secret))
    return Response.json({ error: "Unauthorized." }, { status: 401 });

  const body = (await request.json().catch(() => null)) as
    | {
        type?: string;
        record?: PushSubject & { owner_id?: string; seen?: boolean };
      }
    | (PushSubject & { owner_id?: string; seen?: boolean })
    | null;
  if (!body || typeof body !== "object")
    return Response.json({ error: "Invalid payload." }, { status: 400 });
  if ("type" in body && body.type && body.type !== "INSERT")
    return Response.json({ sent: 0, removed: 0, skipped: "Not an insert." });
  // Supabase database webhooks wrap the new row in `record`.
  const record =
    "record" in body && body.record
      ? body.record
      : (body as PushSubject & { owner_id?: string; seen?: boolean });
  if (typeof record.owner_id !== "string")
    return Response.json({ error: "Invalid payload." }, { status: 400 });

  try {
    const result = await sendPushForNotification(record);
    return Response.json(result);
  } catch (err) {
    return Response.json({ error: (err as Error).message }, { status: 500 });
  }
}
