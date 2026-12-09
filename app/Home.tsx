import BookingSection from "./BookingSection";
import { CLASS_SCHEDULE, WARSAW_TIMEZONE } from "@/lib/schedule";
import { dateLocale, messages, sitePath, type Locale } from "@/messages";

const benefitKeys = ["level", "technique", "flow"] as const;
const modules = ["Mat 1", "Mat 2", "Mat 3", "Movement Principles"];

function BrandMark() {
  return (
    <span className="brandMark" aria-hidden="true">
      <img src="/shoulder-bridge-logo.png" alt="" />
    </span>
  );
}

export default function Home({ locale }: { locale: Locale }) {
  const { home, schedule } = messages[locale];
  const weekday = new Intl.DateTimeFormat(dateLocale[locale], { weekday: "long", timeZone: "UTC" });
  return (
    <main>
      <header className="nav">
        <a className="brand navBrand" href="#top" aria-label={home.nav.home}>
          <span className="brandWord">Pilates</span>
          <span className="brandBy">by Anastasia</span>
        </a>
        <nav aria-label={home.nav.main}>
          <a href="#about">{home.nav.about}</a>
          <a href="#method">{home.nav.approach}</a>
          <a href="#classes">{home.nav.classes}</a>
        </nav>
        <div className="navActions">
          <div className="languageSwitch" role="group" aria-label={home.nav.languages}>
            {(["en", "ru"] as const).map((language) => (
              <a key={language} href={sitePath(language)} lang={language} hrefLang={language}
                aria-current={locale === language ? "page" : undefined}
                aria-label={language === "en" ? "English" : "Русский"}>
                {language.toUpperCase()}
              </a>
            ))}
          </div>
          <a className="navCta" href="#booking">{home.nav.book}</a>
        </div>
      </header>

      <section className="hero" id="top">
        <div className="heroGlow" />
        <div className="heroCopy">
          <p className="eyebrow">{home.hero.eyebrow}</p>
          <h1>{home.hero.title}</h1>
          <p className="heroText">{home.hero.text}</p>
          <div className="heroActions">
            <a className="button primary" href="#email-booking">{home.nav.book} <span>↓</span></a>
            <a className="textLink" href="#method">{home.hero.approach} <span>↓</span></a>
          </div>
        </div>
        <div className="heroVisual">
          <img
            className="heroIllustration"
            src="/hero-shoulder-bridge-2.png"
            alt={home.hero.imageAlt}
          />
        </div>
      </section>

      <section className="about section" id="about">
        <div className="portrait">
          <div className="portraitShape">
            <img src="/about-mat1-manual.png" alt={home.about.image} />
          </div>
        </div>
        <div className="aboutCopy">
          <h2>{home.about.title}</h2>
          <div className="aboutStory">
            {home.about.story.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
          </div>
          <div className="credential">
            <a href="https://www.pilates.com/pilates-certification/" target="_blank" rel="noreferrer">Balanced Body® <span className="externalArrow" aria-hidden="true">{"\u2197\uFE0E"}</span></a>
            <p>{home.about.credential}</p>
          </div>
          <div className="studyList">
            {modules.map((name, index) => <p key={name}><b>{name}</b><span>{home.about.modules[index]}</span></p>)}
          </div>
        </div>
      </section>

      <section className="intro section" id="method">
        <div>
          <h2>{home.method.title}</h2>
        </div>
        <p className="largeText">{home.method.text}</p>
      </section>

      <section className="benefits section">
        {benefitKeys.map((key, index) => (
          <article className="benefit" key={key}>
            <span className="benefitNumber">{String(index + 1).padStart(2, "0")}</span>
            <div className="lineIcon" aria-hidden="true"><i /></div>
            <h3>{home.benefits[key].title}</h3>
            <p>{home.benefits[key].text}</p>
          </article>
        ))}
      </section>

      <section className="classes section" id="classes">
        <div className="classesLead">
          <div className="sectionHeading scheduleInfo">
            <h2>{home.classes.title}</h2>
            <p>{home.classes.text}</p>
            <p className="supportCopy">{home.classes.support}{" "}<a className="textLink supportButton" href="https://buymeacoffee.com/pilates_by_anastasia" target="_blank" rel="noreferrer">{home.classes.coffee} <span className="externalArrow" aria-hidden="true">{"\u2197\uFE0E"}</span></a></p>
          </div>
        </div>
        <div className="priceGrid">
          {Object.values(CLASS_SCHEDULE).map((item) => (
            <article className={`priceCard ${item.classType === "beginner" ? "featured" : ""}`} key={item.classType}>
              <h3>{schedule.names[item.classType]}</h3>
              <p className="price scheduleTime">{weekday.format(new Date(Date.UTC(2024, 0, 7 + item.weekday)))} · {item.time}</p>
              <p className="priceNote">{WARSAW_TIMEZONE} · {home.classes.duration} · {schedule.languages[item.teachingLanguage]}</p>
              <ul>
                {home.classes.features[item.classType].map((feature) => <li key={feature}>✓ {feature}</li>)}
              </ul>
              <a href="#booking">{home.nav.book} <span>→</span></a>
            </article>
          ))}
        </div>
      </section>

      <BookingSection locale={locale} />

      <footer>
        <div className="footerBrand">
          <a className="brand" href="#top"><BrandMark /><span>Pilates by Anastasia</span></a>
          <p>{home.footer.tagline[0]}<br />{home.footer.tagline[1]}</p>
        </div>
        <div className="footerLinks">
          <div>
            <h4>{home.footer.booking}</h4>
            <a href="#email-booking">{home.footer.website}</a>
            <a href="https://t.me/PilatesByAnastasiaBot?start=booking">{home.footer.telegram} <span className="externalArrow" aria-hidden="true">{"\u2197\uFE0E"}</span></a>
          </div>
          <div>
            <h4>{home.footer.links}</h4>
            <a href="https://buymeacoffee.com/pilates_by_anastasia" target="_blank" rel="noreferrer">{home.footer.coffee} <span className="externalArrow" aria-hidden="true">{"\u2197\uFE0E"}</span></a>
            <a href={sitePath(locale, "/privacy")}>{home.footer.privacy}</a>
          </div>
        </div>
      </footer>
    </main>
  );
}
