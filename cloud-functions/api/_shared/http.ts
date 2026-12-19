// 共享:JSON 响应与 Cookie 解析
export function json(
	obj: unknown,
	statusOrInit: number | { status?: number; headers?: Record<string, string> } = 200,
	extraHeaders?: Record<string, string>,
): Response {
	const status = typeof statusOrInit === "number" ? statusOrInit : (statusOrInit.status ?? 200);
	const initHeaders =
		typeof statusOrInit === "object" ? (statusOrInit.headers ?? {}) : (extraHeaders ?? {});
	const res = new Response(JSON.stringify(obj), {
		status,
		headers: { "content-type": "application/json; charset=utf-8", ...initHeaders },
	});
	return res;
}

export function getCookie(request: { headers: Headers }, name: string): string | null {
	const raw = request.headers.get("cookie") ?? "";
	for (const part of raw.split(";")) {
		const [k, ...v] = part.trim().split("=");
		if (k === name) return decodeURIComponent(v.join("="));
	}
	return null;
}

export async function readJson(request: Request): Promise<Record<string, unknown>> {
	try {
		return (await request.json()) as Record<string, unknown>;
	} catch {
		return {};
	}
}

export function str(v: unknown, max = 200): string {
	return typeof v === "string" ? v.trim().slice(0, max) : "";
}
