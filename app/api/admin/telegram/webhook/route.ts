import { getAuthorizedAdmin } from "@/lib/admin-auth";
import { getRuntimeEnv } from "@/lib/runtime-env";
import { registerTelegramWebhook } from "@/lib/telegram";

export const dynamic = "force-dynamic";

export async function POST(request: Request): Promise<Response> {
  if (!(await getAuthorizedAdmin())) {
    return new Response("Forbidden", { status: 403 });
  }

  try {
    await registerTelegramWebhook(getRuntimeEnv());
  } catch {
    const redirectUrl = new URL("/admin/settings", request.url);
    redirectUrl.searchParams.set("action", "telegram_error");
    return Response.redirect(redirectUrl, 303);
  }

  return Response.redirect(new URL("/admin/settings?action=telegram_connected#telegram", request.url), 303);
}
