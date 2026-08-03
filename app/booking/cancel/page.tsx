import Link from "next/link";
import { getRuntimeEnv } from "@/lib/runtime-env";
import { verifyCancellationToken } from "@/lib/security";

export const dynamic = "force-dynamic";

export default async function CancelBookingPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; state?: string }>;
}) {
  const { token, state } = await searchParams;
  const env = getRuntimeEnv();
  const result = state === "cancelled" || state === "already_cancelled" ? state : null;
  const content = result ? {
    cancelled: {
      title: "Запись отменена",
      text: "Мы отменили вашу запись и отправили подтверждение. Будем рады видеть вас в другой раз.",
    },
    already_cancelled: {
      title: "Запись уже отменена",
      text: "Эта ссылка уже была использована. Дополнительных действий не требуется.",
    },
  }[result] : null;

  if (content) {
    return (
      <main className="statusPage">
        <section className="statusCard">
          <p className="eyebrow">PILATES BY ANASTASIA</p>
          <h1>{content.title}</h1>
          <p>{content.text}</p>
          <Link className="button primary" href="/#booking">
            Вернуться к расписанию <span>→</span>
          </Link>
        </section>
      </main>
    );
  }

  const verified =
    token && env.CANCEL_TOKEN_SECRET
      ? await verifyCancellationToken(token, env.CANCEL_TOKEN_SECRET)
      : null;

  return (
    <main className="statusPage">
      <section className="statusCard">
        <p className="eyebrow">PILATES BY ANASTASIA</p>
        <h1>{verified ? "Отменить запись?" : "Ссылка недействительна"}</h1>
        <p>
          {verified
            ? "Подтвердите отмену. Это действие нельзя отменить, но вы сможете записаться снова."
            : "Возможно, ссылка устарела или уже была использована. Проверьте последнее письмо с подтверждением."}
        </p>
        {verified && (
          <form action="/api/bookings/cancel" method="post">
            <input type="hidden" name="token" value={token} />
            <button className="button primary" type="submit">Подтвердить отмену</button>
          </form>
        )}
        <Link className="textLink" href="/#booking">Вернуться к расписанию</Link>
      </section>
    </main>
  );
}
