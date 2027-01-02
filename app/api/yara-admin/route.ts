import { createClient } from "@supabase/supabase-js";
import { z } from "zod";

const standard = z
  .object({
    target: z.string().uuid(),
    operation: z.enum(["suspend", "resume", "delete", "restore"]),
  })
  .strict();
const action = z.union([
  standard,
  standard.extend({
    operation: z.enum(["clear_push", "revoke_qr", "restart_tour"]),
  }),
  standard.extend({
    operation: z.literal("remove"),
    confirmation: z.string().trim().min(1).max(320),
  }),
]);
function reply(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store", Vary: "Authorization" },
  });
}
async function handle(req: Request) {
  const ids = (process.env.YARAPAY_ADMIN_IDS ?? "")
    .split(",")
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
  const token = req.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
    key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const deny = () => reply({ error: "Administrator access required." }, 403);
  if (!ids.length || !token || !key || !url) return deny();
  const server = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const {
    data: { user },
    error,
  } = await server.auth.getUser(token);
  if (error || !user || !ids.includes(user.id)) return deny();
  const { data: state } = await server
    .from("account_states")
    .select("status")
    .eq("owner_id", user.id)
    .single();
  if (state?.status !== "active") return deny();
  if (req.method === "POST") {
    const parsed = action.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return reply({ error: "Invalid request." }, 400);
    if (ids.includes(parsed.data.target.toLowerCase())) return deny();
    const rpc = standard.safeParse(parsed.data).success
      ? "change_account"
      : "admin_control";
    const { error } = await server.rpc(rpc, {
      ...parsed.data,
      administrator: user.id,
    });
    if (error)
      return reply(
        { error: "Action unavailable. Refresh the account list." },
        409,
      );
    return reply({ ok: true });
  }
  const { data, error: failed } = await server.rpc("admin_report");
  if (failed) return reply({ error: "Dashboard unavailable." }, 503);
  return reply({ ...data, protectedIds: ids });
}
export { handle as GET, handle as POST };
