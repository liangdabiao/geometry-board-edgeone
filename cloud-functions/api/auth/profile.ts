// POST /api/auth/profile — 更新昵称 / 头像 URL
import { createClient, type Client } from "@edgeone/makers-pg";
import { json, readJson, str } from "../_shared/http";
import { authFromRequest } from "../_shared/jwt";

function pg(env: Record<string, unknown>): Client {
	return createClient(String(env.PG_URL), String(env.PG_SECRET_KEY));
}

export async function onRequestPost(context: {
	request: Request;
	env: Record<string, unknown>;
}) {
	const env = context.env ?? {};
	const jwtSecret = String(env.JWT_SECRET ?? "");
	const user = await authFromRequest(jwtSecret, context.request);
	if (!user) return json({ error: "unauthorized" }, 401);

	const body = await readJson(context.request);
	const name = str(body.name, 50);
	const image = str(body.image, 500);
	if (!name) return json({ error: "昵称不能为空" }, 400);
	if (image && !/^https?:\/\//.test(image)) {
		return json({ error: "头像必须是 http(s) 图片链接" }, 400);
	}

	const db = pg(env);
	await db
		.from("users")
		.update({ name, image: image || null })
		.eq("id", user.sub);

	return json({ ok: true });
}
