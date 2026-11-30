import Link from "next/link";
import { getRuntimeEnv } from "@/lib/runtime-env";
import { verifyCancellationToken } from "@/lib/security";
import { messages, sitePath, type Locale } from "@/messages";

export type CancellationPageProps = {
  searchParams: Promise<{ token?: string | string[]; state?: string | string[] }>;
};

export default async function CancelBookingPage({
  locale, searchParams,
}: CancellationPageProps & { locale: Locale }) {
  const { token, state } = await searchParams;
  const { cancellation } = messages[locale];
  const { CANCEL_TOKEN_SECRET } = getRuntimeEnv();
  const result = state === "cancelled" || state === "already_cancelled" ? state : null;
  const verified = !result && typeof token === "string" && CANCEL_TOKEN_SECRET
    ? await verifyCancellationToken(token, CANCEL_TOKEN_SECRET)
    : null;
  const content = result ? cancellation[result] : verified ? cancellation.confirm : cancellation.invalid;

  return (
    <main className="statusPage">
      <section className="statusCard">
        <p className="eyebrow">PILATES BY ANASTASIA</p>
        <h1>{content.title}</h1>
        <p>{content.text}</p>
        {verified && (
          <form action="/api/bookings/cancel" method="post">
            <input type="hidden" name="token" value={token} />
            <input type="hidden" name="locale" value={locale} />
            <button className="button primary" type="submit">{cancellation.submit}</button>
          </form>
        )}
        <Link className={result ? "button primary" : "textLink"} href={`${sitePath(locale)}#booking`}>
          {cancellation.return}
        </Link>
      </section>
    </main>
  );
}
