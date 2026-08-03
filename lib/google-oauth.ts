import type { RuntimeEnv } from "@/lib/runtime-env";

function requireValue(value: string | undefined, name: string): string {
  if (!value?.trim()) throw new Error(`Google OAuth is not configured: missing ${name}`);
  return value.trim();
}

export async function getGoogleAccessToken(env: RuntimeEnv): Promise<string> {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: requireValue(env.GOOGLE_CLIENT_ID, "GOOGLE_CLIENT_ID"),
      client_secret: requireValue(env.GOOGLE_CLIENT_SECRET, "GOOGLE_CLIENT_SECRET"),
      refresh_token: requireValue(env.GOOGLE_REFRESH_TOKEN, "GOOGLE_REFRESH_TOKEN"),
      grant_type: "refresh_token",
    }),
  });
  const payload = (await response.json()) as {
    access_token?: string;
    error?: string;
    error_description?: string;
  };
  if (!response.ok || !payload.access_token) {
    const detail = payload.error_description ?? payload.error ?? String(response.status);
    throw new Error(`Google OAuth authorization failed: ${detail}`);
  }
  return payload.access_token;
}
