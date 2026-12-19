// Cloudflare Turnstile 服务端校验(未配置 SECRET 时自动跳过)
export async function verifyTurnstile(token: string | null | undefined): Promise<string | null> {
	const secret = process.env.TURNSTILE_SECRET;
	if (!secret) return null; // not configured → skip
	if (!token) return "请先完成人机验证";
	const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
		method: "POST",
		headers: { "content-type": "application/x-www-form-urlencoded" },
		body: new URLSearchParams({ secret, response: token }),
	});
	const data = (await res.json()) as { success?: boolean };
	return data.success ? null : "人机验证未通过,请刷新重试";
}
