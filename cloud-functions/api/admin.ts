// /api/admin — 管理后台数据与操作(ADMIN_EMAILS 白名单)
// GET ?action=stats | users | ledger | config
// POST ?action=set-config {register_bonus,daily_login} | adjust {email,amount,description}
import { createClient, type Client } from "@edgeone/makers-pg";
import { json, readJson, str } from "./_shared/http";
import { authFromRequest } from "./_shared/jwt";
import { getPointsConfig, setPointsConfig, adjustPoints } from "./_shared/points";

function pg(env: Record<string, unknown>): Client {
	return createClient(String(env.PG_URL), String(env.PG_SECRET_KEY));
}

async function isAdmin(request: Request, env: Record<string, unknown>): Promise<boolean> {
	const jwtSecret = String(env.JWT_SECRET ?? "");
	const u = await authFromRequest(jwtSecret, request);
	const list = String(env.ADMIN_EMAILS ?? "")
		.split(",")
		.map((x) => x.trim().toLowerCase())
		.filter(Boolean);
	return Boolean(u && list.includes(u.email.toLowerCase()));
}

export async function onRequestGet(context: {
	request: Request;
	env: Record<string, unknown>;
}) {
	const env = context.env ?? {};
	const admin = await isAdmin(context.request, env);
	if (!admin) return json({ error: "forbidden" }, 403);

	const db = pg(env);
	const action = new URL(context.request.url).searchParams.get("action") ?? "stats";
	const day = new Date().toISOString().slice(0, 10);

	if (action === "stats") {
		const statsRpc = await db.rpc("admin_stats", { p_day: day });
		const drawRpc = await db.rpc("draw_stats", { p_day: day });
		return json({
			stats: (statsRpc.data as Array<Record<string, unknown>> | null)?.[0] ?? {},
			draw: (drawRpc.data as Array<Record<string, unknown>> | null)?.[0] ?? {},
		});
	}

	if (action === "users") {
		const rows = await db
			.from("users")
			.select("id, name, email, email_verified, password_hash, created_at")
			.order("created_at", { ascending: false })
			.limit(200);
		const users = (rows.data as Array<Record<string, unknown>> | null) ?? [];
		// 每用户今日作图次数
		const draws = await db
			.from("points_ledger")
			.select("user_id, amount")
			.eq("reason", "draw_spend")
			.eq("day", day);
		const drawMap = new Map<string, number>();
		for (const d of (draws.data as Array<{ user_id: string; amount: number }> | null) ?? []) {
			drawMap.set(d.user_id, (drawMap.get(d.user_id) ?? 0) + 1);
		}
		const oauth = await db.from("oauth_accounts").select("user_id, provider");
		const providerMap = new Map<string, string>();
		for (const o of (oauth.data as Array<{ user_id: string; provider: string }> | null) ?? []) {
			if (!providerMap.has(o.user_id)) providerMap.set(o.user_id, o.provider);
		}
		// 每用户余额(流水求和,一次 RPC 汇总)
		const balRpc = await db.rpc("user_balances");
		const balanceMap = new Map<string, number>();
		for (const b of (balRpc.data as Array<{ user_id: string; balance: number }> | null) ?? []) {
			balanceMap.set(b.user_id, b.balance);
		}
		return json({
			users: users.map((u) => ({
				id: u.id,
				name: u.name,
				email: u.email,
				verified: Boolean(u.email_verified),
				hasPassword: Boolean(u.password_hash),
				provider: providerMap.get(String(u.id)) ?? (u.password_hash ? "email" : ""),
				todayDraws: drawMap.get(String(u.id)) ?? 0,
				balance: balanceMap.get(String(u.id)) ?? 0,
			})),
		});
	}

	if (action === "ledger") {
		const sp = new URL(context.request.url).searchParams;
		const page = Math.max(1, Number.parseInt(sp.get("page") ?? "1", 10) || 1);
		const pageSize = 30;
		const rows = await db
			.from("points_ledger")
			.select("id, user_id, amount, reason, description, created_at")
			.order("id", { ascending: false })
			.range((page - 1) * pageSize, page * pageSize - 1);
		const countRpc = await db.rpc("ledger_count");
		const total = Number((countRpc.data as number[] | null)?.[0] ?? 0);
		const users = await db.from("users").select("id, name, email");
		const um = new Map(
			((users.data as Array<{ id: string; name: string | null; email: string | null }> | null) ?? []).map(
				(u) => [u.id, { name: u.name, email: u.email }],
			),
		);
		return json({
			page,
			pageSize,
			total,
			ledger:
				((rows.data as Array<Record<string, unknown>> | null) ?? []).map((r) => ({
					...r,
					user: um.get(String(r.user_id)) ?? null,
				})),
		});
	}

	if (action === "config") {
		return json({ config: await getPointsConfig(env) });
	}

	return json({ error: "unknown action" }, 400);
}

export async function onRequestPost(context: {
	request: Request;
	env: Record<string, unknown>;
}) {
	const env = context.env ?? {};
	const admin = await isAdmin(context.request, env);
	if (!admin) return json({ error: "forbidden" }, 403);

	const url = new URL(context.request.url);
	const action = url.searchParams.get("action") ?? "";
	const body = await readJson(context.request);

	if (action === "set-config") {
		const register = Number(body.register_bonus);
		const daily = Number(body.daily_login);
		if (!Number.isInteger(register) || register < 0 || !Number.isInteger(daily) || daily < 0) {
			return json({ error: "数值必须是非负整数" }, 400);
		}
		try {
			await setPointsConfig(env, "register_bonus", register);
			await setPointsConfig(env, "daily_login", daily);
			return json({ ok: true });
		} catch (e) {
			return json({ error: (e as Error).message }, 500);
		}
	}

	if (action === "adjust") {
		const email = str(body.email, 200).toLowerCase();
		const amount = Number(body.amount);
		const description = str(body.description, 100);
		if (!email) return json({ error: "请输入用户邮箱" }, 400);
		if (!Number.isInteger(amount) || amount === 0) {
			return json({ error: "调整数量必须是非零整数(可负)" }, 400);
		}
		const db = pg(env);
		const rows = await db.from("users").select("id").eq("email", email).limit(1);
		const user = (rows.data as Array<{ id: string }> | null)?.[0];
		if (!user) return json({ error: "未找到该邮箱的用户" }, 404);
		try {
			await adjustPoints(env, user.id, amount, description);
			return json({ ok: true });
		} catch (e) {
			return json({ error: (e as Error).message }, 500);
		}
	}

	return json({ error: "unknown action" }, 400);
}
