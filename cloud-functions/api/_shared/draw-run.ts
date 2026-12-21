// 一次「作图发送」的短期票据:HMAC 签名 + 过期时间,绑定 userId。
// 工具循环每步都是一次 /api/llm-proxy POST,但计费必须按用户发送动作只扣一次:
// /api/draw-run 先原子扣费并签发票据,循环内各 step 用 x-draw-run 头验票免扣
// (直接刷 llm-proxy 的请求无票据,仍按原逻辑余额预检 + 上游成功后扣一次)。
const encoder = new TextEncoder();

function b64url(bytes: Uint8Array): string {
	let s = "";
	for (const b of bytes) s += String.fromCharCode(b);
	return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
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

export async function issueRunTicket(secret: string, userId: string, ttlSeconds = 600): Promise<string> {
	const exp = Date.now() + ttlSeconds * 1000;
	const payload = b64url(encoder.encode(JSON.stringify({ uid: userId, exp })));
	const sig = await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(payload));
	return `${payload}.${b64url(new Uint8Array(sig))}`;
}

export async function verifyRunTicket(secret: string, token: string, userId: string): Promise<boolean> {
	if (!secret || !token) return false;
	const [payload, sigB64] = token.split(".");
	if (!payload || !sigB64) return false;
	const expected = await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(payload));
	const expectedB64 = b64url(new Uint8Array(expected));
	if (sigB64.length !== expectedB64.length) return false;
	let diff = 0;
	for (let i = 0; i < sigB64.length; i++) diff |= sigB64.charCodeAt(i) ^ expectedB64.charCodeAt(i);
	if (diff !== 0) return false;
	try {
		const bin = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
		const data = JSON.parse(bin) as { uid?: string; exp?: number };
		return data.uid === userId && typeof data.exp === "number" && data.exp > Date.now();
	} catch {
		return false;
	}
}
