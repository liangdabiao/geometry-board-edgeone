// POST /api/auth/login — 邮箱密码登录
import { createClient, type Client } from "@edgeone/makers-pg";
import { json, readJson, str } from "../_shared/http";
import { signJwt } from "../_shared/jwt";
import { verifyPassword } from "../_shared/password";
import { verifyTurnstile } from "../_shared/turnstile";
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
	const tsError = await verifyTurnstile(str(body.turnstileToken, 2000));
	if (tsError) return json({ error: tsError }, 400);

	const email = str(body.email, 200).toLowerCase();
	const password = str(body.password, 100);
	if (!email || !password) return json({ error: "请输入邮箱和密码" }, 400);

	const db = pg(env);
	const rows = await db
		.from("users")
		.select("id, name, email, password_hash, email_verified, role")
		.eq("email", email)
		.limit(1);
	const user = (rows.data as Array<{
		id: string;
		name: string | null;
		email: string | null;
		password_hash: string | null;
		email_verified: string | null;
		role: string;
	}> | null)?.[0];

	if (!user || !user.password_hash) return json({ error: "邮箱或密码不正确" }, 401);
	const ok = await verifyPassword(password, user.password_hash);
	if (!ok) return json({ error: "邮箱或密码不正确" }, 401);
	// 验证开关关闭时不拦截(存量未验证账号也可正常登录)
	if (!user.email_verified && String(env.REQUIRE_EMAIL_VERIFICATION ?? "") === "true") {
		return json({ error: "邮箱尚未验证,请回到注册流程完成验证码校验" }, 403);
	}

	// 每日登录奖励(幂等,规则值存 points_config 表)
	try {
		await grantOnce(env, user.id, "daily_login");
	} catch (e) {
		console.error("daily bonus failed:", e);
	}

	const adminList = String(env.ADMIN_EMAILS ?? "")
		.split(",")
		.map((s) => s.trim().toLowerCase())
		.filter(Boolean);
	const role = adminList.includes(email) ? "admin" : "user";

	const token = await signJwt(jwtSecret, {
		sub: user.id,
		email,
		name: user.name ?? "",
		role,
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
