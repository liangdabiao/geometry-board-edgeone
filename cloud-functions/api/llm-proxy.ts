// POST /api/llm-proxy — AI 网关代理:登录门禁 → 扣 10 积分 → Key 注入 → SSE 透传
// GET  → 探测 { serverKey, baseURL, model }(登录)
import { createClient, type Client } from "@edgeone/makers-pg";
import { json } from "./_shared/http";
import { authFromRequest } from "./_shared/jwt";
import { spendPoints, userBalance } from "./_shared/points";
import { verifyRunTicket } from "./_shared/draw-run";

function pg(env: Record<string, unknown>): Client {
	return createClient(String(env.PG_URL), String(env.PG_SECRET_KEY));
}

const ALLOWED_HOSTS = new Set([
	"api.deepseek.com",
	"ai-gateway.edgeone.link",
]);
const PRIVATE_HOST =
	/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.0\.0\.0|\[::1\]|.*\.(internal|local|lan)$)/i;

function pick(headers: Headers, name: string): string {
	return headers.get(name) ?? "";
}

function aiConfig(env: Record<string, unknown>): {
	baseURL: string;
	model: string;
	key: string;
	official: boolean;
} {
	// 用户已授权:优先用官方 DeepSeek key(DEEPSEEK_API_KEY),没有才回退 EdgeOne 网关
	const officialKey = String(env.DEEPSEEK_API_KEY ?? "");
	if (officialKey) {
		return {
			baseURL: String(env.DEEPSEEK_BASE_URL ?? "https://api.deepseek.com/v1"),
			// 官方 API 模型名必须是 deepseek-flash(与网关 @makers/deepseek-v4-flash 是同一模型)。
			// deepseek-chat 是"关闭推理"的旧别名,绝对不要用(复杂题作图会严重出错)。
			model: String(env.DEEPSEEK_MODEL ?? "deepseek-flash"),
			key: officialKey,
			official: true,
		};
	}
	const makersKey = String(env.MAKERS_MODELS_KEY ?? "");
	if (makersKey) {
		// EdgeOne 网关只认 @makers/ 前缀的模型名;环境里的 DEEPSEEK_MODEL=deepseek-flash
		// 是给官方 API 用的写法,不能直接拿去调网关。
		const envModel = String(env.DEEPSEEK_MODEL ?? "");
		return {
			baseURL: "https://ai-gateway.edgeone.link/v1",
			model: envModel.startsWith("@makers/") ? envModel : "@makers/deepseek-v4-flash",
			key: makersKey,
			official: false,
		};
	}
	return {
		baseURL: String(env.DEEPSEEK_BASE_URL ?? "https://api.deepseek.com/v1"),
		model: String(env.DEEPSEEK_MODEL ?? "deepseek-flash"),
		key: "",
		official: true,
	};
}

export async function onRequestGet(context: {
	request: Request;
	env: Record<string, unknown>;
}) {
	const user = await authFromRequest(String(context.env.JWT_SECRET ?? ""), context.request);
	if (!user) return json({ error: "unauthorized" }, 401);
	const cfg = aiConfig(context.env);
	if (cfg.official && cfg.model === "deepseek-chat") {
		return json({ error: "DEEPSEEK_MODEL 配置错误:deepseek-chat 是关闭推理的旧别名,必须用 deepseek-flash" }, 500);
	}
	return json({ serverKey: Boolean(cfg.key), baseURL: cfg.baseURL, model: cfg.model });
}

export async function onRequestPost(context: {
	request: Request;
	env: Record<string, unknown>;
}) {
	const env = context.env ?? {};
	const user = await authFromRequest(String(env.JWT_SECRET ?? ""), context.request);
	if (!user) return json({ error: "请先登录" }, 401);

	const cfg = aiConfig(env);
	if (!cfg.key) {
		return json({ error: "服务端未配置模型 Key(DEEPSEEK_API_KEY 或 MAKERS_MODELS_KEY)" }, 500);
	}
	if (cfg.official && cfg.model === "deepseek-chat") {
		return json({ error: "DEEPSEEK_MODEL 配置错误:deepseek-chat 是关闭推理的旧别名,必须用 deepseek-flash" }, 500);
	}

	const cost = Number(env.DRAW_COST ?? "10");

	// ── 计费票据(一次发送只扣一次):工具循环内各 step 带 x-draw-run,验票免扣 ──
	const runTicket = pick(context.request.headers, "x-draw-run");
	const ticketValid = runTicket
		? await verifyRunTicket(String(env.JWT_SECRET ?? ""), runTicket, user.sub)
		: false;

	// ── 余额预检(无票据时;真正的扣费在上游成功响应后才执行,避免上游报错白扣积分) ──
	if (!ticketValid) {
		const preBalance = await userBalance(env, user.sub);
		if (preBalance < cost) {
			return json(
				{ error: `积分不足:本次作图需要 ${cost} 积分,当前余额 ${preBalance}。每日登录可领取积分。`, code: "insufficient_points" },
				402,
			);
		}
	}

	// ── 目标校验 ──
	const target = pick(context.request.headers, "x-target-url");
	if (!target) return json({ error: "missing x-target-url" }, 400);
	let parsed: URL;
	try {
		parsed = new URL(target);
	} catch {
		return json({ error: "bad target url" }, 400);
	}
	const serverHost = new URL(cfg.baseURL).host.toLowerCase();
	const targetHost = parsed.host.toLowerCase();
	const allowed = new Set([...ALLOWED_HOSTS, serverHost]);
	if (
		parsed.protocol !== "https:" ||
		!targetHost ||
		PRIVATE_HOST.test(targetHost) ||
		!allowed.has(targetHost)
	) {
		return json({ error: "target host not allowed" }, 403);
	}

	// ── 请求体限高 ──
	let body = await context.request.text();
	if (new TextEncoder().encode(body).length > 6_000_000) {
		return json({ error: "请求体过大:请减少图片数量或换用更小的图片" }, 413);
	}

	// ── 官方 API 强制开推理:deepseek-flash 默认 high,这里显式写入 reasoning_effort ──
	// (与 CF 版 llm-proxy 的 withReasoningEffort 同样处理,防止客户端参数把推理关掉)
	if (cfg.official && body) {
		try {
			const obj = JSON.parse(body) as Record<string, unknown>;
			if (obj && typeof obj === "object" && !Array.isArray(obj)) {
				const want = String(env.DEEPSEEK_REASONING_EFFORT ?? "high");
				obj.reasoning_effort = ["low", "high", "max"].includes(want) ? want : "high";
				body = JSON.stringify(obj);
			}
		} catch { /* 非 JSON 原样转发 */ }
	}

	// ── 转发(Key 注入) ──
	let upstream: Response;
	try {
		upstream = await fetch(target, {
			method: "POST",
			headers: {
				"content-type": pick(context.request.headers, "content-type") || "application/json",
				accept: pick(context.request.headers, "accept") || "*/*",
				authorization: `Bearer ${cfg.key}`,
			},
			body: body || undefined,
		});
	} catch (e) {
		return json({ error: "upstream fetch failed: " + (e as Error).message }, 502);
	}

	if (!upstream.ok) {
		let detail = "";
		try {
			const raw = await upstream.text();
			const parsedErr = JSON.parse(raw) as { error?: { message?: string }; message?: string };
			detail = String(parsedErr?.error?.message ?? parsedErr?.message ?? raw).slice(0, 400);
		} catch { /* ignore */ }
		return json(
			{
				error: `模型服务返回 ${upstream.status}:${detail || "无详细信息"}`,
				code: "upstream_error",
				upstreamStatus: upstream.status,
			},
			upstream.status,
		);
	}

	// ── 积分扣费:持有效票据则已由 /api/draw-run 扣过,不再扣;否则上游成功后扣一次 ──
	let balanceAfter: number;
	if (ticketValid) {
		try {
			balanceAfter = await userBalance(env, user.sub);
		} catch {
			balanceAfter = -1;
		}
	} else {
		try {
			const r = await spendPoints(env, user.sub, cost);
			if (!r.ok) {
				return json(
					{ error: `积分不足:本次作图需要 ${cost} 积分,当前余额 ${r.balance}。每日登录可领取积分。`, code: "insufficient_points" },
					402,
				);
			}
			balanceAfter = r.balance;
		} catch (e) {
			// 积分记账故障不阻断作图
			console.error("spend points failed:", e);
			balanceAfter = -1;
		}
	}

	const resHeaders = new Headers();
	for (const name of ["content-type", "cache-control", "x-request-id"]) {
		const v = upstream.headers.get(name);
		if (v) resHeaders.set(name, v);
	}
	if (!resHeaders.has("cache-control")) resHeaders.set("cache-control", "no-store");
	resHeaders.set("x-points-balance", String(balanceAfter));

	let responseBody: ReadableStream<Uint8Array> | null = null;
	if (upstream.body) {
		const reader = upstream.body.getReader();
		responseBody = new ReadableStream<Uint8Array>({
			async pull(controller) {
				const { done, value } = await reader.read();
				if (done) controller.close();
				else controller.enqueue(value);
			},
			cancel(reason) {
				return reader.cancel(reason);
			},
		});
	}

	return new Response(responseBody, { status: upstream.status, headers: resHeaders });
}
