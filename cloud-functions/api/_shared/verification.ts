// 邮箱验证码(注册验证 / 密码重置):存 PG verification_codes 表,60s 防重发,15 分钟有效
import { pg } from "./pg";

export type MailPurpose = "register" | "reset";

const CODE_TTL_MIN = 15;
const RESEND_COOLDOWN_MS = 60 * 1000;

function ident(purpose: MailPurpose, email: string) {
	return `${purpose}:${email.toLowerCase()}`;
}

function randomCode(): string {
	return String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, "0");
}

async function sha256Hex(value: string): Promise<string> {
	const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
	return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function sendCode(
	env: Record<string, unknown>,
	purpose: MailPurpose,
	email: string,
): Promise<{ error?: string }> {
	const { sendMail } = await import("./mail");
	const db = pg(env);
	const id = ident(purpose, email);

	// 防重发:存在 14 分钟内未过期的码 → 刚发过
	const fresh = await db
		.from("verification_codes")
		.select("code_hash")
		.eq("identifier", id)
		.gt("expires_at", new Date(Date.now() + (CODE_TTL_MIN - 1) * 60_000).toISOString())
		.limit(1);
	if ((((fresh.data ?? []) as unknown) as unknown[]).length > 0) {
		return { error: "发送过于频繁,请 1 分钟后再试" };
	}

	const code = randomCode();
	const codeHash = await sha256Hex(code);
	const { error } = await db.from("verification_codes").insert({
		identifier: id,
		code_hash: codeHash,
		expires_at: new Date(Date.now() + CODE_TTL_MIN * 60_000).toISOString(),
	});
	if (error) return { error: "验证码存储失败:" + error.message };

	const subject =
		purpose === "register"
			? `注册验证码:${code}(15 分钟内有效)`
			: `重置密码验证码:${code}(15 分钟内有效)`;
	const text =
		purpose === "register"
			? `欢迎注册!你的邮箱验证码是 ${code},15 分钟内有效。如果不是你本人操作,请忽略本邮件。`
			: `你正在重置密码,验证码是 ${code},15 分钟内有效。如果不是你本人操作,请忽略本邮件。`;
	const html = `<div style="font-family:sans-serif;max-width:480px;margin:0 auto;padding:24px">
<h2 style="color:#7c3aed">${purpose === "register" ? "注册验证" : "重置密码"}</h2>
<p>你的验证码:</p>
<p style="font-size:32px;font-weight:bold;letter-spacing:8px;color:#111">${code}</p>
<p style="color:#888;font-size:13px">15 分钟内有效。如果不是你本人操作,请忽略本邮件。</p>
</div>`;

	try {
		await sendMail({ to: email, subject, text, html });
		return {};
	} catch (e) {
		return { error: `验证码邮件发送失败:${e instanceof Error ? e.message : String(e)}` };
	}
}

export async function verifyCode(
	env: Record<string, unknown>,
	purpose: MailPurpose,
	email: string,
	code: string,
): Promise<{ ok: boolean }> {
	const db = pg(env);
	const id = ident(purpose, email);
	const codeHash = await sha256Hex(code.trim());

	const rows = await db
		.from("verification_codes")
		.select("code_hash")
		.eq("identifier", id)
		.eq("code_hash", codeHash)
		.gt("expires_at", new Date().toISOString())
		.limit(1);

	if ((((rows.data ?? []) as unknown) as unknown[]).length === 0) return { ok: false };

	// 单次使用:立即销毁
	await db.from("verification_codes").delete().eq("identifier", id).eq("code_hash", codeHash);
	return { ok: true };
}
