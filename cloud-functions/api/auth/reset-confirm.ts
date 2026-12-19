// POST /api/auth/reset-confirm — 验证码 + 新密码 → 更新并签发新会话
import { createClient, type Client } from "@edgeone/makers-pg";
import { json, readJson, str } from "../_shared/http";
import { signJwt } from "../_shared/jwt";
import { verifyCode } from "../_shared/verification";
import { hashPassword } from "../_shared/password";

function pg(env: Record<string, unknown>): Client {
	return createClient(String(env.PG_URL), String(env.PG_SECRET_KEY));
}

export async function onRequestPost(context: {
	request: Request;
	env: Record<string, unknown>;
}) {
	const env = context.env ?? {};
	const jwtSecret = String(env.JWT_SECRET ?? "");
	const body = await readJson(context.request);
	const email = str(body.email, 200).toLowerCase();
	const code = str(body.code, 10);
	const password = str(body.password, 100);
	if (!email || !code) return json({ error: "参数不完整" }, 400);
	if (password.length < 8) return json({ error: "新密码至少 8 位" }, 400);

	const check = await verifyCode(env, "reset", email, code);
	if (!check.ok) return json({ error: "验证码错误或已过期" }, 400);

	const db = pg(env);
	const passwordHash = await hashPassword(password);
	const rows = await db
		.from("users")
		.update({ password_hash: passwordHash })
		.eq("email", email)
		.select("id, name, role");
	const user = (rows.data as Array<{ id: string; name: string | null; role: string }> | null)?.[0];
	if (!user) return json({ error: "用户不存在" }, 404);

	const adminList = String(env.ADMIN_EMAILS ?? "")
		.split(",")
		.map((s) => s.trim().toLowerCase())
		.filter(Boolean);
	const role = adminList.includes(email) ? "admin" : "user";
	const token = await signJwt(jwtSecret, { sub: user.id, email, name: user.name ?? "", role });

	return json(
		{ ok: true },
		{
			headers: {
				"set-cookie": `gb_token=${encodeURIComponent(
					token,
				)}; HttpOnly; Secure; SameSite=Lax; Max-Age=604800; Path=/`,
			},
		},
	);
}
