function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "");
}

function base64UrlToBytes(value: string): Uint8Array {
  const base64 = value.replaceAll("-", "+").replaceAll("_", "/");
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=");
  const binary = atob(padded);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

export function isBookingId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{40}$/u.test(value);
}

export async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return bytesToBase64Url(new Uint8Array(digest));
}

async function hmac(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(value),
  );
  return bytesToBase64Url(new Uint8Array(signature));
}

export function createNonce(): string {
  return bytesToBase64Url(crypto.getRandomValues(new Uint8Array(18)));
}

export async function createCancellationToken(
  bookingId: string,
  nonce: string,
  secret: string,
): Promise<string> {
  const payload = `${bookingId}.${nonce}`;
  return `${payload}.${await hmac(secret, payload)}`;
}

export async function verifyCancellationToken(
  token: string,
  secret: string,
): Promise<{ bookingId: string; nonce: string } | null> {
  const [bookingId, nonce, signature, extra] = token.split(".");
  if (!bookingId || !nonce || !signature || extra || !/^[A-Za-z0-9_-]{43}$/u.test(signature)) return null;

  const payload = `${bookingId}.${nonce}`;
  const expected = await hmac(secret, payload);
  const actualBytes = base64UrlToBytes(signature);
  const expectedBytes = base64UrlToBytes(expected);
  if (actualBytes.length !== expectedBytes.length) return null;

  let mismatch = 0;
  for (let index = 0; index < actualBytes.length; index += 1) {
    mismatch |= actualBytes[index] ^ expectedBytes[index];
  }
  return mismatch === 0 ? { bookingId, nonce } : null;
}
