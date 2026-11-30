import Link from "next/link";
import { messages, sitePath, type Locale } from "@/messages";

export default function PrivacyPage({ locale }: { locale: Locale }) {
  const { privacy } = messages[locale];
  return (
    <main className="legalPage">
      <Link href={sitePath(locale)} className="legalBack">← Pilates by Anastasia</Link>
      <p className="eyebrow">{privacy.eyebrow}</p>
      <h1>{privacy.title}</h1>
      <p>{privacy.intro}</p>
      {[privacy.providers, privacy.retention, privacy.protection].map(({ title, text }) => (
        <section key={title}>
          <h2>{title}</h2>
          <p>{text}</p>
        </section>
      ))}
    </main>
  );
}
