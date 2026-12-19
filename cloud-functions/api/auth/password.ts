// POST /api/auth/password — 修改密码(已有密码需验证当前;OAuth 用户可首设)
import { createClient, type Client } from "@edgeone/makers-pg";
import { json, readJson, str } from "../_shared/http";
import { authFromRequest } from "../_shared/jwt";
import { hashPassword, verifyPassword } from "../_shared/password";

function pg(env: Record<string, unknown>): Client {
	return createClient(String(env.PG_URL), String(env.PG_SECRET_KEY));
}

export async function onRequestPost(context: {
	request: Request;
	env: Record<string, unknown>;
}) {
	const env = context.env ?? {};
	const user = await authFromRequest(String(env.JWT_SECRET ?? ""), context.request);
	if (!user) return json({ error: "unauthorized" }, 401);

	const body = await readJson(context.request);
	const current = str(body.current, 100);
	const next = str(body.next, 100);
	if (next.length < 8) return json({ error: "新密码至少 8 位" }, 400);

	const db = pg(env);
	const rows = await db
		.from("users")
		.select("password_hash")
		.eq("id", user.sub)
		.limit(1);
	const row = (rows.data as Array<{ password_hash: string | null }> | null)?.[0];
	if (!row) return json({ error: "用户不存在" }, 404);

	if (row.password_hash) {
		if (!current) return json({ error: "请输入当前密码" }, 400);
		const ok = await verifyPassword(current, row.password_hash);
		if (!ok) return json({ error: "当前密码不正确" }, 400);
	}

	const passwordHash = await hashPassword(next);
	await db.from("users").update({ password_hash: passwordHash }).eq("id", user.sub);
	return json({ ok: true });
}
