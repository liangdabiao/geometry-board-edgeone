// GET /api/points — 余额 + 个人流水(最近 50 条)
import { createClient, type Client } from "@edgeone/makers-pg";
import { json } from "./_shared/http";
import { authFromRequest } from "./_shared/jwt";
import { userBalance } from "./_shared/points";

function pg(env: Record<string, unknown>): Client {
	return createClient(String(env.PG_URL), String(env.PG_SECRET_KEY));
}

export async function onRequestGet(context: {
	request: Request;
	env: Record<string, unknown>;
}) {
	const env = context.env ?? {};
	const user = await authFromRequest(String(env.JWT_SECRET ?? ""), context.request);
	if (!user) return json({ error: "unauthorized" }, 401);

	const db = pg(env);
	const balance = await userBalance(env, user.sub);
	const ledger = await db
		.from("points_ledger")
		.select("id, amount, reason, description, created_at")
		.eq("user_id", user.sub)
		.order("id", { ascending: false })
		.limit(50);

	return json({ balance, ledger: ledger.data ?? [] });
}
