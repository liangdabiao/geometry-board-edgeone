// /api/drawings — 作品 CRUD(makers-pg)
// GET            列表(元数据)
// GET ?id=       单幅完整数据
// POST           创建/更新 { id?, title, ggbData, thumb? }(id 属主校验)
// PATCH ?id=     重命名 { title }
// DELETE ?id=    删除
import { createClient, type Client } from "@edgeone/makers-pg";
import { json, readJson, str } from "./_shared/http";
import { authFromRequest } from "./_shared/jwt";

const MAX_GGB_CHARS = 1_500_000;
const MAX_PER_USER = 50;

function pg(env: Record<string, unknown>): Client {
	return createClient(String(env.PG_URL), String(env.PG_SECRET_KEY));
}

async function auth(context: { request: Request; env: Record<string, unknown> }) {
	const jwtSecret = String(context.env.JWT_SECRET ?? "");
	return authFromRequest(jwtSecret, context.request);
}

export async function onRequestGet(context: {
	request: Request;
	env: Record<string, unknown>;
}) {
	const user = await auth(context);
	if (!user) return json({ error: "unauthorized" }, 401);
	const db = pg(context.env);

	const url = new URL(context.request.url);
	const id = url.searchParams.get("id");

	if (id) {
		const rows = await db
			.from("drawings")
			.select("id, title, ggb_data, created_at, updated_at")
			.eq("id", id)
			.eq("user_id", user.sub)
			.limit(1);
		const row = (rows.data as Array<Record<string, unknown>> | null)?.[0];
		if (!row) return json({ error: "not found" }, 404);
		return json({
			drawing: {
				id: row.id,
				title: row.title,
				ggbData: row.ggb_data,
				createdAt: row.created_at,
				updatedAt: row.updated_at,
			},
		});
	}

	const rows = await db
		.from("drawings")
		.select("id, title, thumb, updated_at")
		.eq("user_id", user.sub)
		.order("updated_at", { ascending: false })
		.limit(200);
	return json({ drawings: rows.data ?? [] });
}

export async function onRequestPost(context: {
	request: Request;
	env: Record<string, unknown>;
}) {
	const user = await auth(context);
	if (!user) return json({ error: "unauthorized" }, 401);
	const db = pg(context.env);

	const body = await readJson(context.request);
	const id = typeof body.id === "string" && body.id ? body.id : crypto.randomUUID();
	const title = (typeof body.title === "string" && body.title.trim().slice(0, 80)) || "未命名作品";
	const ggbData = typeof body.ggbData === "string" ? body.ggbData : "";
	const thumb = typeof body.thumb === "string" ? body.thumb : null;

	if (!ggbData) return json({ error: "缺少画板数据" }, 400);
	if (ggbData.length > MAX_GGB_CHARS) {
		return json(
			{ error: `作品数据过大(约 ${Math.round(ggbData.length / 1024)}KB),上限 1.5MB` },
			413,
		);
	}

	const now = new Date().toISOString();

	// 更新路径(属主校验)
	if (body.id) {
		const owned = await db
			.from("drawings")
			.select("id")
			.eq("id", String(body.id))
			.eq("user_id", user.sub)
			.limit(1);
		if ((((owned.data ?? []) as unknown) as unknown[]).length > 0) {
			await db
				.from("drawings")
				.update({ title, ggb_data: ggbData, thumb, updated_at: now })
				.eq("id", String(body.id));
			return json({ ok: true, id: body.id });
		}
	}

	// 新建路径:数量上限
	const countRows = await db
		.from("drawings")
		.select("id")
		.eq("user_id", user.sub);
	if ((((countRows.data ?? []) as unknown) as unknown[]).length >= MAX_PER_USER) {
		return json({ error: `作品库已满(上限 ${MAX_PER_USER} 幅),请先删除部分作品` }, 409);
	}

	const ins = await db
		.from("drawings")
		.insert({
			id,
			user_id: user.sub,
			title,
			ggb_data: ggbData,
			thumb,
			created_at: now,
			updated_at: now,
		})
		.select("id");
	if (ins.error) return json({ error: ins.error.message }, 500);
	return json({ ok: true, id }, 201);
}

export async function onRequestPatch(context: {
	request: Request;
	env: Record<string, unknown>;
}) {
	const user = await auth(context);
	if (!user) return json({ error: "unauthorized" }, 401);
	const db = pg(context.env);

	const url = new URL(context.request.url);
	const id = url.searchParams.get("id");
	const body = await readJson(context.request);
	const title = str(body.title, 80);
	if (!id || !title) return json({ error: "缺少 id 或标题" }, 400);

	await db
		.from("drawings")
		.update({ title, updated_at: new Date().toISOString() })
		.eq("id", id)
		.eq("user_id", user.sub);
	return json({ ok: true });
}

export async function onRequestDelete(context: {
	request: Request;
	env: Record<string, unknown>;
}) {
	const user = await auth(context);
	if (!user) return json({ error: "unauthorized" }, 401);
	const db = pg(context.env);

	const url = new URL(context.request.url);
	const id = url.searchParams.get("id");
	if (!id) return json({ error: "缺少 id" }, 400);

	await db.from("drawings").delete().eq("id", id).eq("user_id", user.sub);
	return json({ ok: true });
}
