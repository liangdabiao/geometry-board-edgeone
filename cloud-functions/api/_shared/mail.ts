// Resend 邮件发送(HTTP,平台无关)
export async function sendMail(options: {
	to: string;
	subject: string;
	text: string;
	html?: string;
}): Promise<void> {
	const apiKey = process.env.MAIL_RESEND_API_KEY;
	if (!apiKey) throw new Error("MAIL_RESEND_API_KEY 未配置");
	const from = process.env.MAIL_FROM ?? "onboarding@resend.dev";
	const res = await fetch("https://api.resend.com/emails", {
		method: "POST",
		headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
		body: JSON.stringify({
			from,
			to: [options.to],
			subject: options.subject,
			text: options.text,
			html: options.html,
		}),
	});
	if (!res.ok) {
		const data = (await res.json().catch(() => ({}))) as { message?: string };
		throw new Error(`邮件发送失败(${res.status}):${data.message ?? "未知错误"}`);
	}
}
