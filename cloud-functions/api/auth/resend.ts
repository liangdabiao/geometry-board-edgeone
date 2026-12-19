// POST /api/auth/resend — 重发验证码 { email, purpose: "register" | "reset" }
import { json, readJson, str } from "../_shared/http";
import { sendCode } from "../_shared/verification";

export async function onRequestPost(context: {
	request: Request;
	env: Record<string, unknown>;
}) {
	const body = await readJson(context.request);
	const email = str(body.email, 200).toLowerCase();
	const purpose = str(body.purpose, 20) === "reset" ? "reset" : "register";
	if (!email) return json({ error: "缺少邮箱" }, 400);

	const res = await sendCode(context.env ?? {}, purpose, email);
	if (res.error) return json({ error: res.error }, 429);
	return json({ ok: true });
}
