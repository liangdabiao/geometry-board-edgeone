// GET /api/auth/me — 会话信息 + 积分余额
import { createClient, type Client } from "@edgeone/makers-pg";
import { json } from "../_shared/http";
import { authFromRequest } from "../_shared/jwt";
import { userBalance } from "../_shared/points";

function pg(env: Record<string, unknown>): Client {
	return createClient(String(env.PG_URL), String(env.PG_SECRET_KEY));
}

export async function onRequestGet(context: {
	request: Request;
	env: Record<string, unknown>;
}) {
	const env = context.env ?? {};
	const jwtSecret = String(env.JWT_SECRET ?? "");
	const user = await authFromRequest(jwtSecret, context.request);
	if (!user) return json({ user: null }, 401);

	const adminList = String(env.ADMIN_EMAILS ?? "")
		.split(",")
		.map((s) => s.trim().toLowerCase())
		.filter(Boolean);
	const role = adminList.includes(user.email.toLowerCase()) ? "admin" : "user";

	const db = pg(env);
	const rows = await db
		.from("users")
		.select("name, image, password_hash")
		.eq("id", user.sub)
		.limit(1);
	const row = (rows.data as Array<{ name: string | null; image: string | null; password_hash: string | null }> | null)?.[0];

	const balance = await userBalance(env, user.sub);

	return json({
		user: {
			id: user.sub,
			email: user.email,
			name: row?.name ?? user.name ?? null,
			image: row?.image ?? null,
			passwordHash: Boolean(row?.password_hash),
			role,
			points: balance,
		},
	});
}
