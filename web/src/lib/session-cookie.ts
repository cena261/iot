// Signed session cookie for the analytics app. No imports at all, so the proxy
// can use it: Web Crypto only. Value = base64url(user|expUnix) + "." +
// base64url(HMAC-SHA256(secret, payload)).
export const SESSION_COOKIE = "n18_session";
const TTL_S = 8 * 3600;
const encoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) return null;
  const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function createSession(secret: string, user: string): Promise<string> {
  const payload = encoder.encode(`${user}|${Math.floor(Date.now() / 1000) + TTL_S}`);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(secret), payload));
  return `${toBase64Url(payload)}.${toBase64Url(signature)}`;
}

// Returns the user, or null for a missing, forged or expired cookie.
// crypto.subtle.verify compares in constant time.
export async function verifySession(secret: string | undefined, value: string | undefined): Promise<string | null> {
  if (!secret || !value) return null;
  const [payloadPart, signaturePart, extra] = value.split(".");
  if (!payloadPart || !signaturePart || extra !== undefined) return null;
  try {
    const payload = fromBase64Url(payloadPart), signature = fromBase64Url(signaturePart);
    if (!payload || !signature || !(await crypto.subtle.verify("HMAC", await hmacKey(secret), signature, payload))) return null;
    const text = new TextDecoder().decode(payload), separator = text.lastIndexOf("|");
    const user = text.slice(0, separator), expires = Number(text.slice(separator + 1));
    return separator > 0 && Number.isSafeInteger(expires) && expires > Date.now() / 1000 ? user : null;
  } catch {
    return null;
  }
}
