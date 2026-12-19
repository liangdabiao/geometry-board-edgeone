// POST /api/auth/verify-register — 注册第二步:验证码校验 + 标记已验证 + 签发 JWT Cookie + 注册奖励
import { createClient, type Client } from "@edgeone/makers-pg";
import { json, readJson, str } from "../_shared/http";
import { signJwt } from "../_shared/jwt";
import { verifyCode } from "../_shared/verification";
import { grantOnce } from "../_shared/points";

function pg(env: Record<string, unknown>): Client {
	return createClient(String(env.PG_URL), String(env.PG_SECRET_KEY));
}

export async function onRequestPost(context: {
	request: Request;
	env: Record<string, unknown>;
}) {
	const env = context.env ?? {};
	const jwtSecret = String(env.JWT_SECRET ?? "");
	if (!jwtSecret) return json({ error: "服务端未配置 JWT_SECRET" }, 500);

	const body = await readJson(context.request);
	const email = str(body.email, 200).toLowerCase();
	const password = str(body.password, 100);
	const code = str(body.code, 10);
	if (!email || !password || !code) return json({ error: "参数不完整" }, 400);

	const check = await verifyCode(env, "register", email, code);
	if (!check.ok) return json({ error: "验证码错误或已过期" }, 400);

	const db = pg(env);
	const rows = await db
		.from("users")
		.update({ email_verified: new Date().toISOString() })
		.eq("email", email)
		.select("id, name, role");
	const user = (rows.data as Array<{ id: string; name: string | null; role: string }> | null)?.[0];
	if (!user) return json({ error: "用户不存在" }, 404);

	// 注册奖励(唯一索引幂等,规则值存 points_config 表)
	try {
		await grantOnce(env, user.id, "register_bonus");
	} catch (e) {
		console.error("register bonus failed:", e);
	}

	const token = await signJwt(jwtSecret, {
		sub: user.id,
		email,
		name: user.name ?? "",
		role: user.role ?? "user",
	});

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
