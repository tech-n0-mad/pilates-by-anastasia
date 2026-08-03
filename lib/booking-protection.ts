import { sha256 } from "@/lib/security";
import { requireDb, type RuntimeEnv } from "@/lib/runtime-env";

const WINDOW_MS = 60 * 60 * 1000;
const MAX_ATTEMPTS = 6;

function clientIp(request: Request): string {
  const cloudflareIp = request.headers.get("cf-connecting-ip");
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return cloudflareIp ?? forwarded ?? "unknown";
}

export async function allowBookingAttempt(env: RuntimeEnv, request: Request): Promise<boolean> {
  const salt = env.RATE_LIMIT_SECRET?.trim() || env.CANCEL_TOKEN_SECRET?.trim();
  if (!salt) return true;
  const key = await sha256(`booking-rate-limit:v1:${salt}:${clientIp(request)}`);
  const db = requireDb(env);
  const now = Date.now();
  const current = await db.prepare(
    "SELECT window_started_at, attempts FROM booking_rate_limits WHERE key = ?",
  ).bind(key).first<{ window_started_at: number; attempts: number }>();
  const withinWindow = current && now - current.window_started_at < WINDOW_MS;
  const attempts = withinWindow ? current.attempts + 1 : 1;
  await db.prepare(
    `INSERT INTO booking_rate_limits (key, window_started_at, attempts, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET window_started_at = excluded.window_started_at,
       attempts = excluded.attempts, updated_at = excluded.updated_at`,
  ).bind(key, withinWindow ? current.window_started_at : now, attempts, now).run();
  return attempts <= MAX_ATTEMPTS;
}

export async function verifyTurnstile(
  env: RuntimeEnv,
  token: unknown,
  request: Request,
): Promise<boolean> {
  const secret = env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) return true;
  if (typeof token !== "string" || !token) return false;
  const form = new FormData();
  form.set("secret", secret);
  form.set("response", token);
  form.set("remoteip", clientIp(request));
  try {
    const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: form,
    });
    const result = await response.json() as { success?: boolean };
    return response.ok && result.success === true;
  } catch {
    return false;
  }
}
