// POST /api/auth/reset-request — 忘记密码:发重置验证码
import { createClient, type Client } from "@edgeone/makers-pg";
import { json, readJson, str } from "../_shared/http";
import { sendCode } from "../_shared/verification";

function pg(env: Record<string, unknown>): Client {
	return createClient(String(env.PG_URL), String(env.PG_SECRET_KEY));
}

export async function onRequestPost(context: {
	request: Request;
	env: Record<string, unknown>;
}) {
	const env = context.env ?? {};
	const body = await readJson(context.request);
	const email = str(body.email, 200).toLowerCase();
	if (!email) return json({ error: "请输入邮箱" }, 400);

	const db = pg(env);
	const rows = await db
		.from("users")
		.select("id, password_hash")
		.eq("email", email)
		.limit(1);
	const user = (rows.data as Array<{ id: string; password_hash: string | null }> | null)?.[0];

	// 明确提示优先于防枚举(自用项目策略)
	if (!user) return json({ error: "该邮箱未注册" }, 404);
	if (!user.password_hash) {
		return json({ error: "该账号使用 Google/GitHub 登录,无需重置密码" }, 400);
	}

	const sendRes = await sendCode(env, "reset", email);
	if (sendRes.error) return json({ error: sendRes.error }, 500);
	return json({ ok: true, email });
}
