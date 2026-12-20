// POST /api/auth/register — 注册第一步:校验 + 建号(未验证)+ 发验证码
import { createClient, type Client } from "@edgeone/makers-pg";
import { json, readJson, str } from "../_shared/http";
import { verifyTurnstile } from "../_shared/turnstile";
import { sendCode } from "../_shared/verification";
import { hashPassword } from "../_shared/password";
import { signJwt } from "../_shared/jwt";
import { grantOnce } from "../_shared/points";

function pg(env: Record<string, unknown>): Client {
	return createClient(String(env.PG_URL), String(env.PG_SECRET_KEY));
}

// 邮箱验证码总开关:仅当 REQUIRE_EMAIL_VERIFICATION=true 时强制验证。
// 邮件服务未就绪(如 Resend 域名未通过)期间保持关闭,注册即视为已验证并直接登录。
function verificationRequired(env: Record<string, unknown>): boolean {
	return String(env.REQUIRE_EMAIL_VERIFICATION ?? "") === "true";
}

export async function onRequestPost(context: {
	request: Request;
	env: Record<string, unknown>;
}) {
	const env = context.env ?? {};
	const body = await readJson(context.request);

	const tsError = await verifyTurnstile(str(body.turnstileToken, 2000));
	if (tsError) return json({ error: tsError }, 400);

	const name = str(body.name, 50);
	const email = str(body.email, 200).toLowerCase();
	const password = str(body.password, 100);
	if (!name) return json({ error: "昵称不能为空" }, 400);
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "邮箱格式不正确" }, 400);
	if (password.length < 8) return json({ error: "密码至少 8 位" }, 400);

	const db = pg(env);
	const existing = await db.from("users").select("id, email_verified").eq("email", email).limit(1);
	const row = (existing.data as Array<{ id: string; email_verified: string | null }> | null)?.[0];

	const jwtSecret = String(env.JWT_SECRET ?? "");
	if (verificationRequired(env) && !jwtSecret) {
		return json({ error: "服务端未配置 JWT_SECRET" }, 500);
	}

	// 开关关闭:注册即视为已验证,建号 + 注册奖励 + 直接签发 JWT 登录
	if (!verificationRequired(env)) {
		if (row) {
			return json({ error: "该邮箱已被注册,请直接登录" }, 409);
		}
		const passwordHash = await hashPassword(password);
		const ins = await db
			.from("users")
			.insert({ name, email, password_hash: passwordHash, email_verified: new Date().toISOString() })
			.select("id, name, role");
		if (ins.error) return json({ error: "注册失败:" + ins.error.message }, 500);
		const user = (ins.data as Array<{ id: string; name: string | null; role: string }> | null)?.[0];
		if (!user) return json({ error: "注册失败" }, 500);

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
			{ ok: true, email, verified: true },
			{
				headers: {
					"set-cookie": `gb_token=${encodeURIComponent(
						token,
					)}; HttpOnly; Secure; SameSite=Lax; Max-Age=604800; Path=/`,
				},
			},
		);
	}

	if (row) {
		// 未验证的同邮箱账号:覆盖资料与密码,重走验证
		const passwordHash = await hashPassword(password);
		await db.from("users").update({ name, password_hash: passwordHash }).eq("id", row.id);
	} else {
		const passwordHash = await hashPassword(password);
		const ins = await db
			.from("users")
			.insert({ name, email, password_hash: passwordHash })
			.select("id");
		if (ins.error) return json({ error: "注册失败:" + ins.error.message }, 500);
	}

	const sendRes = await sendCode(env, "register", email);
	if (sendRes.error) return json({ error: sendRes.error }, 500);

	return json({ ok: true, email });
}
