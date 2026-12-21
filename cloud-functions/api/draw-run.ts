// POST /api/draw-run — 开始一次作图发送:校验余额并原子扣费一次,签发工具循环用短期票据
// 响应:{ ok: true, ticket, balance } 或 402 { error, code: "insufficient_points", balance }
import { json } from "./_shared/http";
import { authFromRequest } from "./_shared/jwt";
import { spendPoints } from "./_shared/points";
import { issueRunTicket } from "./_shared/draw-run";

export async function onRequestPost(context: {
	request: Request;
	env: Record<string, unknown>;
}) {
	const env = context.env ?? {};
	const user = await authFromRequest(String(env.JWT_SECRET ?? ""), context.request);
	if (!user) return json({ error: "请先登录后再使用 AI 作图" }, 401);

	const cost = Number(env.DRAW_COST ?? "10");
	if (!Number.isInteger(cost) || cost <= 0) {
		return json({ error: "DRAW_COST 配置非法" }, 500);
	}

	try {
		// 原子扣减(余额不足 spent=false)
		const r = await spendPoints(env, user.sub, cost);
		if (!r.ok) {
			return json(
				{
					error: `积分不足:本次作图需要 ${cost} 积分,当前余额 ${r.balance}。每日登录可领取积分。`,
					code: "insufficient_points",
					balance: r.balance,
				},
				402,
			);
		}
		const ticket = await issueRunTicket(String(env.JWT_SECRET ?? ""), user.sub);
		return json({ ok: true, ticket, balance: r.balance });
	} catch (e) {
		return json({ error: "扣费失败:" + (e as Error).message }, 500);
	}
}
