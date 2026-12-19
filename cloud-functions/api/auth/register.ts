// POST /api/auth/register — 注册第一步:校验 + 建号(未验证)+ 发验证码
import { createClient, type Client } from "@edgeone/makers-pg";
import { json, readJson, str } from "../_shared/http";
import { verifyTurnstile } from "../_shared/turnstile";
import { sendCode } from "../_shared/verification";
import { hashPassword } from "../_shared/password";

function pg(env: Record<string, unknown>): Client {
	return createClient(String(env.PG_URL), String(env.PG_SECRET_KEY));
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

	if (row) {
		if (row.email_verified) return json({ error: "该邮箱已被注册,请直接登录" }, 409);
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
