import {
  pushConfigured,
  sendPushToOwner,
  verifyUserToken,
} from "../../../../lib/push-server";

export const runtime = "nodejs";

export async function POST(request: Request) {
  if (!pushConfigured())
    return Response.json(
      { error: "Push notifications are not configured on the server." },
      { status: 503 },
    );
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token)
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  try {
    const user = await verifyUserToken(token);
    if (!user)
      return Response.json({ error: "Unauthorized." }, { status: 401 });
    const result = await sendPushToOwner(user.id, {
      title: "Splitly test notification",
      body: "Push notifications work on this device. You’ll be alerted about requests and payments.",
      url: "/notifications",
      tag: "hisab-test",
    });
    if (!result.sent)
      return Response.json(
        {
          error:
            result.skipped ??
            "This device has no active notification subscription. Turn notifications off and on again.",
          ...result,
        },
        { status: 400 },
      );
    return Response.json(result);
  } catch (err) {
    return Response.json(
      { error: (err as Error).message },
      { status: 500 },
    );
  }
}
