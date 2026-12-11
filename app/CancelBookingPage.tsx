import Link from "next/link";
import { getEmailCancellationState } from "@/lib/bookings";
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
  const env = getRuntimeEnv();
  const { CANCEL_TOKEN_SECRET } = env;
  const result = state === "cancelled" || state === "already_cancelled" || state === "closed" ? state : null;
  const verified = !result && typeof token === "string" && CANCEL_TOKEN_SECRET
    ? await verifyCancellationToken(token, CANCEL_TOKEN_SECRET)
    : null;
  const eligibility = verified ? await getEmailCancellationState(env, verified.bookingId, verified.nonce) : "invalid";
  const content = result ? cancellation[result]
    : eligibility === "eligible" ? cancellation.confirm : cancellation[eligibility];

  return (
    <main className="statusPage">
      <section className="statusCard">
        <p className="eyebrow">PILATES BY ANASTASIA</p>
        <h1>{content.title}</h1>
        <p>{content.text}</p>
        {eligibility === "eligible" && (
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
