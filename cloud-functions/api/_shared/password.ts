// PBKDF2-SHA256 密码哈希(Web Crypto)。格式:pbkdf2$<iter>$<salt b64url>$<hash b64url>
const encoder = new TextEncoder();
const ITERATIONS = 100_000;

function b64url(bytes: Uint8Array): string {
	let s = "";
	for (const b of bytes) s += String.fromCharCode(b);
	return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromB64url(value: string): Uint8Array {
	let v = value.replace(/-/g, "+").replace(/_/g, "/");
	while (v.length % 4 !== 0) v += "=";
	const bin = atob(v);
	const out = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
	return out;
}

async function derive(password: string, salt: Uint8Array, iterations: number, bits: number) {
	const key = await crypto.subtle.importKey(
		"raw",
		encoder.encode(password),
		"PBKDF2",
		false,
		["deriveBits"],
	);
	return new Uint8Array(
		await crypto.subtle.deriveBits(
			{ name: "PBKDF2", salt: salt as BufferSource, iterations, hash: "SHA-256" },
			key,
			bits,
		),
	);
}

export async function hashPassword(password: string): Promise<string> {
	const salt = crypto.getRandomValues(new Uint8Array(16));
	const hash = await derive(password, salt, ITERATIONS, 256);
	return `pbkdf2$${ITERATIONS}$${b64url(salt)}$${b64url(hash)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
	const parts = stored.split("$");
	if (parts.length !== 4 || parts[0] !== "pbkdf2") return false;
	const iterations = Number(parts[1]);
	if (!Number.isFinite(iterations) || iterations < 1) return false;
	const salt = fromB64url(parts[2]);
	const expected = fromB64url(parts[3]);
	const actual = await derive(password, salt, iterations, expected.length * 8);
	if (actual.length !== expected.length) return false;
	let diff = 0;
	for (let i = 0; i < expected.length; i++) diff |= actual[i] ^ expected[i];
	return diff === 0;
}
