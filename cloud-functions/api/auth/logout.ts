// POST /api/auth/logout — 清除会话 Cookie
export async function onRequestPost() {
	return new Response(JSON.stringify({ ok: true }), {
		headers: {
			"content-type": "application/json; charset=utf-8",
			"set-cookie":
				"gb_token=; HttpOnly; Secure; SameSite=Lax; Max-Age=0; Path=/",
		},
	});
}
