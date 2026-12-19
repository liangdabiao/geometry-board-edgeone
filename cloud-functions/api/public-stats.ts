// GET /api/public-stats — 落地页公开统计(仅注册用户总数)
import { createClient, type Client } from "@edgeone/makers-pg";
import { json } from "./_shared/http";

export async function onRequestGet(context: { env: Record<string, unknown> }) {
	const db = createClient(
		String(context.env.PG_URL ?? ""),
		String(context.env.PG_PUBLISHABLE_KEY ?? context.env.PG_SECRET_KEY ?? ""),
	);
	const count = await db.rpc("public_user_count");
	return json({ totalUsers: (count.data as number[] | null)?.[0] ?? null });
}
