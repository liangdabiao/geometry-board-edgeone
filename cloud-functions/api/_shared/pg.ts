// EdgeOne Makers PostgreSQL 客户端(绑定注入 PG_URL / PG_SECRET_KEY)
import { createClient, type Client } from "@edgeone/makers-pg";

let cached: Client | null = null;

export function pg(env: Record<string, unknown>): Client {
	if (cached) return cached;
	const url = String(env.PG_URL ?? "");
	const key = String(env.PG_SECRET_KEY ?? "");
	if (!url || !key) {
		throw new Error("数据库未绑定:请先创建 Makers PostgreSQL 并绑定到项目(alias=PG)");
	}
	cached = createClient(url, key);
	return cached;
}
