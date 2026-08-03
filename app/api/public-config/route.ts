import { getRuntimeEnv } from "@/lib/runtime-env";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  return Response.json({
    turnstileSiteKey: getRuntimeEnv().TURNSTILE_SITE_KEY?.trim() || null,
  });
}
