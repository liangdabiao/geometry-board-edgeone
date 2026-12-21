// GET /api/auth/oauth?provider=google|github [&code=...&state=...]
//  - 无 code:302 到授权页(state 防 CSRF,写入临时 Cookie)
//  - 有 code:换取令牌 → 拉用户信息 → upsert → 签发 JWT Cookie → 302 回前端
import { createClient, type Client } from "@edgeone/makers-pg";
import { signJwt } from "../_shared/jwt";

function pg(env: Record<string, unknown>): Client {
	return createClient(String(env.PG_URL), String(env.PG_SECRET_KEY));
}

function html(title: string, message: string): Response {
	return new Response(
		`<!doctype html><meta charset="utf-8"><title>${title}</title><body style="font-family:sans-serif;text-align:center;padding-top:80px"><h2>${title}</h2><p>${message}</p><p><a href="/">返回首页</a></p>`,
		{ status: 200, headers: { "content-type": "text/html; charset=utf-8" } },
	);
}

function redirect(url: string, extraHeaders?: Record<string, string>): Response {
	return new Response(null, { status: 302, headers: { location: url, ...(extraHeaders ?? {}) } });
}

function originOf(request: Request): string {
	// EdgeOne 云函数里 host 头会被改写成内部域名(pages-pro-*.qcloudteo.com),
	// 真实访问域名在 eo-pages-host 头里;只有本地/其他平台才回退 host。
	const proto =
		request.headers.get("x-forwarded-proto") ??
		request.headers.get("x-scf-request-proto") ??
		"https";
	const host =
		request.headers.get("eo-pages-host") ??
		request.headers.get("x-forwarded-host") ??
		request.headers.get("host") ??
		"";
	return `${proto}://${host}`;
}

interface OAuthUser {
	email: string;
	name: string | null;
	image: string | null;
	providerAccountId: string;
}

async function fetchOAuthUser(
	provider: string,
	code: string,
	env: Record<string, unknown>,
	redirectUri: string,
): Promise<OAuthUser> {
	const clientId = String(env[`${provider.toUpperCase()}_CLIENT_ID`] ?? "");
	const clientSecret = String(env[`${provider.toUpperCase()}_CLIENT_SECRET`] ?? "");
	if (!clientId || !clientSecret) throw new Error("服务端未配置该 OAuth 提供商");

	let tokenURL: string;
	let userURL: string;
	let tokenBody: URLSearchParams;

	if (provider === "google") {
		tokenURL = "https://oauth2.googleapis.com/token";
		userURL = "https://www.googleapis.com/oauth2/v3/userinfo";
		tokenBody = new URLSearchParams({
			code,
			client_id: clientId,
			client_secret: clientSecret,
			redirect_uri: redirectUri,
			grant_type: "authorization_code",
		});
	} else {
		tokenURL = "https://github.com/login/oauth/access_token";
		userURL = "https://api.github.com/user";
		tokenBody = new URLSearchParams({
			code,
			client_id: clientId,
			client_secret: clientSecret,
			redirect_uri: redirectUri,
		});
	}

	const tokenRes = await fetch(tokenURL, {
		method: "POST",
		headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
		body: tokenBody,
	});
	const tokenData = (await tokenRes.json()) as { access_token?: string; error?: string };
	if (!tokenData.access_token) throw new Error("换取令牌失败:" + (tokenData.error ?? "无 access_token"));

	const userRes = await fetch(userURL, {
		headers: { authorization: `Bearer ${tokenData.access_token}`, "user-agent": "geometry-board" },
	});
	const u = (await userRes.json()) as {
		sub?: string;
		id?: number;
		email?: string | null;
		name?: string | null;
		picture?: string | null;
		avatar_url?: string | null;
	};

	const providerAccountId = provider === "google" ? String(u.sub ?? "") : String(u.id ?? "");
	if (!providerAccountId) throw new Error("无法获取第三方用户标识");
	return {
		email: String(u.email ?? ""),
		name: u.name ?? null,
		image: (u.picture ?? u.avatar_url) ?? null,
		providerAccountId,
	};
}

export async function onRequestGet(context: {
	request: Request;
	env: Record<string, unknown>;
}) {
	const env = context.env ?? {};
	const request = context.request;
	const url = new URL(request.url);
	const provider = url.searchParams.get("provider") === "github" ? "github" : "google";
	const origin = originOf(request);
	const redirectUri = `${origin}/api/auth/oauth?provider=${provider}`;

	const clientId = String(env[`${provider.toUpperCase()}_CLIENT_ID`] ?? "");
	if (!clientId) return html("未配置", `${provider} 登录尚未配置,请联系管理员。`);

	const code = url.searchParams.get("code");

	// ── 授权页跳转 ──
	if (!code) {
		const state = crypto.randomUUID();
		const authorize = new URL(
			provider === "google"
				? "https://accounts.google.com/o/oauth2/v2/auth"
				: "https://github.com/login/oauth/authorize",
		);
		authorize.searchParams.set("client_id", clientId);
		authorize.searchParams.set("redirect_uri", redirectUri);
		authorize.searchParams.set("response_type", "code");
		authorize.searchParams.set("state", state);
		if (provider === "google") {
			authorize.searchParams.set("scope", "openid email profile");
		} else {
			authorize.searchParams.set("scope", "read:user user:email");
		}
		const stateCookie = `gb_oauth_state=${state}; HttpOnly; Secure; SameSite=Lax; Max-Age=600; Path=/`;
		return redirect(authorize.toString(), { "set-cookie": stateCookie });
	}

	// ── 回调:校验 state → 换取用户 ──
	const stateCookie = request.headers.get("cookie") ?? "";
	const stateMatch = stateCookie.match(/gb_oauth_state=([^;]+)/);
	if (!stateMatch || stateMatch[1] !== url.searchParams.get("state")) {
		return html("登录失败", "state 校验失败,请重试。");
	}

	try {
		const oauthUser = await fetchOAuthUser(provider, code, env, redirectUri);
		if (!oauthUser.email) throw new Error("第三方账号未提供邮箱");

		const email = oauthUser.email.toLowerCase();
		const db = pg(env);

		// 先按 OAuth 绑定找
		const bindings = await db
			.from("oauth_accounts")
			.select("user_id")
			.eq("provider", provider)
			.eq("provider_account_id", oauthUser.providerAccountId)
			.limit(1);
		let userId = (bindings.data as Array<{ user_id: string }> | null)?.[0]?.user_id;

		if (!userId) {
			// 按邮箱找已有账号;没有则创建
			const byEmail = await db.from("users").select("id").eq("email", email).limit(1);
			userId = (byEmail.data as Array<{ id: string }> | null)?.[0]?.id;
			if (!userId) {
				const created = await db
					.from("users")
					.insert({ name: oauthUser.name, email, image: oauthUser.image, email_verified: new Date().toISOString() })
					.select("id");
				userId = (created.data as Array<{ id: string }> | null)?.[0]?.id;
			}
		}
		if (!userId) throw new Error("账号处理失败");

		// upsert OAuth 绑定
		const bindExists = await db
			.from("oauth_accounts")
			.select("provider")
			.eq("provider", provider)
			.eq("provider_account_id", oauthUser.providerAccountId)
			.limit(1);
		if ((((bindExists.data ?? []) as unknown) as unknown[]).length === 0) {
			await db.from("oauth_accounts").insert({
				provider,
				provider_account_id: oauthUser.providerAccountId,
				user_id: userId,
			});
		}

		const adminList = String(env.ADMIN_EMAILS ?? "")
			.split(",")
			.map((s2) => s2.trim().toLowerCase())
			.filter(Boolean);
		const role = adminList.includes(email) ? "admin" : "user";

		const jwtSecret = String(env.JWT_SECRET ?? "");
		const token = await signJwt(jwtSecret, { sub: userId, email, name: oauthUser.name ?? "", role });

		return redirect(
			"/#/draw",
			{
				"set-cookie": `gb_token=${encodeURIComponent(
					token,
				)}; HttpOnly; Secure; SameSite=Lax; Max-Age=604800; Path=/`,
			},
		);
	} catch (e) {
		return html("登录失败", (e as Error).message);
	}
}
