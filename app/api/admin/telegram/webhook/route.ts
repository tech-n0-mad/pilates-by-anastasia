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
  } catch (error) {
    const redirectUrl = new URL("/admin", request.url);
    redirectUrl.searchParams.set("telegram", "error");
    redirectUrl.searchParams.set(
      "telegram_message",
      error instanceof Error ? error.message.slice(0, 180) : "Неизвестная ошибка",
    );
    return Response.redirect(redirectUrl, 303);
  }

  return Response.redirect(new URL("/admin#telegram-setup", request.url), 303);
}
