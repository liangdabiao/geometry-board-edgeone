// 积分:发放(幂等 RPC)/ 消耗 / 余额 / 调整 — 规则值存 points_config 表(后台可改)
import { createClient, type Client } from "@edgeone/makers-pg";

const CONFIG_DEFAULTS: Record<string, number> = {
	register_bonus: 100,
	daily_login: 10,
};

function pgClient(env: Record<string, unknown>): Client {
	return createClient(String(env.PG_URL), String(env.PG_SECRET_KEY));
}

export async function getPointsConfig(env: Record<string, unknown>): Promise<Record<string, number>> {
	const db = pgClient(env);
	const { data, error } = await db.from("points_config").select("key, value");
	const out = { ...CONFIG_DEFAULTS };
	if (!error && data) {
		for (const row of data as Array<{ key: string; value: number }>) {
			out[row.key] = row.value;
		}
	}
	return out;
}

export async function setPointsConfig(
	env: Record<string, unknown>,
	key: string,
	value: number,
): Promise<void> {
	const db = pgClient(env);
	const { error } = await db
		.from("points_config")
		.upsert({ key, value });
	if (error) throw new Error(error.message);
}

export async function userBalance(env: Record<string, unknown>, userId: string): Promise<number> {
	const db = pgClient(env);
	const { data, error } = await db.rpc("user_balance", { p_user: userId });
	if (error) return 0;
	return (data as number[] | null)?.[0] ?? 0;
}

/** 幂等发放(唯一索引去重):返回实际发放数(重复发放返回 0) */
export async function grantOnce(
	env: Record<string, unknown>,
	userId: string,
	reason: "register_bonus" | "daily_login",
): Promise<number> {
	const config = await getPointsConfig(env);
	const amount = config[reason] ?? 0;
	if (amount <= 0) return 0;
	const db = pgClient(env);
	const { data, error } = await db.rpc("grant_once", {
		p_user: userId,
		p_reason: reason,
		p_amount: amount,
		p_desc: reason === "register_bonus" ? "注册奖励" : "每日登录奖励",
	});
	if (error) throw new Error(error.message);
	return (data as number[] | null)?.[0] ?? 0;
}

/** 原子扣减:余额不足时 spent=false */
export async function spendPoints(
	env: Record<string, unknown>,
	userId: string,
	amount: number,
): Promise<{ ok: boolean; balance: number }> {
	const db = pgClient(env);
	const { data, error } = await db.rpc("spend_points", {
		p_user: userId,
		p_amount: amount,
		p_desc: "AI 作图消耗",
	});
	if (error) throw new Error(error.message);
	const r = (data as Array<{ balance: number; spent: boolean }> | null)?.[0];
	return { ok: Boolean(r?.spent), balance: r?.balance ?? 0 };
}

export async function adjustPoints(
	env: Record<string, unknown>,
	userId: string,
	amount: number,
	description: string,
): Promise<void> {
	const db = pgClient(env);
	const { error } = await db.from("points_ledger").insert({
		user_id: userId,
		amount,
		reason: "admin_adjust",
		day: new Date().toISOString().slice(0, 10),
		description: description || "管理员调整",
	});
	if (error) throw new Error(error.message);
}
