// HS256 JWT 签发/校验(Web Crypto,边缘运行时可用)
const encoder = new TextEncoder();

function b64url(bytes: Uint8Array): string {
	let s = "";
	for (const b of bytes) s += String.fromCharCode(b);
	return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlJson(obj: unknown): string {
	return b64url(new TextEncoder().encode(JSON.stringify(obj)));
}

async function hmacKey(secret: string): Promise<CryptoKey> {
	return crypto.subtle.importKey(
		"raw",
		encoder.encode(secret),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign"],
	);
}

export async function signJwt(
	secret: string,
	payload: Record<string, unknown>,
	ttlSeconds = 7 * 24 * 3600,
): Promise<string> {
	const header = b64urlJson({ alg: "HS256", typ: "JWT" });
	const now = Math.floor(Date.now() / 1000);
	const body = b64urlJson({ ...payload, iat: now, exp: now + ttlSeconds });
	const data = `${header}.${body}`;
	const sig = await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(data));
	return `${data}.${b64url(new Uint8Array(sig))}`;
}

export async function verifyJwt(
	secret: string,
	token: string,
): Promise<Record<string, unknown> | null> {
	const parts = token.split(".");
	if (parts.length !== 3) return null;
	const [header, body, sig] = parts;
	const data = `${header}.${body}`;
	const expected = b64url(
		new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(data))),
	);
	if (sig.length !== expected.length) return null;
	let diff = 0;
	for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i);
	if (diff !== 0) return null;
	try {
		const payload = JSON.parse(new TextDecoder().decode(b64urlDecode(body))) as Record<string, unknown>;
		const exp = Number(payload.exp ?? 0);
		if (exp < Math.floor(Date.now() / 1000)) return null;
		return payload;
	} catch {
		return null;
	}
}

function b64urlDecode(s: string): Uint8Array {
	s = s.replace(/-/g, "+").replace(/_/g, "/");
	while (s.length % 4 !== 0) s += "=";
	const bin = atob(s);
	const out = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
	return out;
}

export type AuthUser = { sub: string; email: string; name?: string };

/** 从 Cookie 里解析并校验 JWT,返回用户声明(无效返回 null)。 */
export async function authFromRequest(
	secret: string,
	request: { headers: Headers },
): Promise<AuthUser | null> {
	const raw = request.headers.get("cookie") ?? "";
	let token: string | null = null;
	for (const part of raw.split(";")) {
		const [k, ...v] = part.trim().split("=");
		if (k === "gb_token") token = decodeURIComponent(v.join("="));
	}
	if (!token) return null;
	const payload = await verifyJwt(secret, token);
	if (!payload || typeof payload.sub !== "string" || typeof payload.email !== "string") return null;
	return { sub: payload.sub, email: payload.email, name: payload.name as string | undefined };
}
