// GET /api/config — 前端公开配置(无需登录)
export async function onRequestGet(context: { env: Record<string, unknown> }) {
	return json({
		turnstileSiteKey: String(context.env.TURNSTILE_SITE_KEY ?? "") || null,
		githubEnabled: Boolean(
			context.env.GITHUB_CLIENT_ID && context.env.GITHUB_CLIENT_SECRET,
		),
		googleEnabled: Boolean(
			context.env.GOOGLE_CLIENT_ID && context.env.GOOGLE_CLIENT_SECRET,
		),
	});
}

function json(obj: unknown, status = 200): Response {
	return new Response(JSON.stringify(obj), {
		status,
		headers: { "content-type": "application/json; charset=utf-8" },
	});
}
