import { getRuntimeEnv } from "@/lib/runtime-env";

export const dynamic = "force-dynamic";

export async function GET(): Promise<Response> {
  const username = getRuntimeEnv().TELEGRAM_BOT_USERNAME?.replace(/^@/u, "");
  if (!username) {
    return new Response(
      "Telegram-запись ещё настраивается. Пожалуйста, воспользуйтесь формой с email.",
      { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } },
    );
  }
  return Response.redirect(`https://t.me/${encodeURIComponent(username)}?start=booking`, 302);
}
