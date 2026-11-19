"use client";

import BookingSection from "./BookingSection";

const benefits = [
  {
    number: "01",
    title: "Под ваш уровень",
    text: <>
      У каждого упражнения есть несколько вариантов.<br className="desktopBreak" />{" "}
      Можно начать с основ и постепенно добавлять сложность.
    </>,
  },
  {
    number: "02",
    title: "Внимание к технике",
    text: <>
      Я подробно объясняю движения и подсказываю,<br className="desktopBreak" />{" "}
      на что обратить внимание. Инструкции чёткие,<br className="desktopBreak" />{" "}
      поэтому не нужно постоянно смотреть на экран.
    </>,
  },
  {
    number: "03",
    title: "Плавный флоу",
    text: <>
      Одно движение естественно переходит в другое,<br className="desktopBreak" />{" "}
      поэтому тренировки комфортны и при этом эффективны.
    </>,
  },
];

const classes = [
  {
    name: "Здоровая спина",
    price: "Вторник · 19:00",
    note: "по времени Кракова · 60 минут",
    features: ["Для всех уровней", "Акцент на силу и мобильность спины", "Идеально для тех, кто много работает за компьютером"],
    featured: true,
  },
  {
    name: "Все тело",
    price: "Суббота · 09:00",
    note: "по времени Кракова · 60 минут",
    features: ["Для всех уровней", "Развитие силы", "Более интенсивная практика для тех, кто уже занимался йогой или в зале"],
  },
];

function BrandMark() {
  return (
    <span className="brandMark" aria-hidden="true">
      <img src="/shoulder-bridge-logo.png" alt="" />
    </span>
  );
}

export default function Home() {
  return (
    <main>
      <header className="nav">
        <a className="brand navBrand" href="#top" aria-label="Pilates by Anastasia — на главную">
          <span className="brandWord">Pilates</span>
          <span className="brandBy">by Anastasia</span>
        </a>
        <nav aria-label="Основная навигация">
          <a href="#about">Обо мне</a>
          <a href="#method">Подход</a>
          <a href="#classes">Расписание и цены</a>
        </nav>
        <a className="navCta" href="#booking">Записаться</a>
      </header>

      <section className="hero" id="top">
        <div className="heroGlow" />
        <div className="heroCopy">
          <p className="eyebrow">ПИЛАТЕС НА МАТЕ · ОНЛАЙН</p>
          <h1>Движение, которое<br className="desktopBreak" />{" "}помогает чувствовать<br className="desktopBreak" />{" "}себя лучше</h1>
          <p className="heroText">
            Плавные, чётко выстроенные занятия пилатесом для тех, кто много времени
            проводит за компьютером.
          </p>
          <div className="heroActions">
            <a className="button primary" href="#email-booking">Записаться <span>↓</span></a>
            <a className="textLink" href="#method">Узнать о подходе <span>↓</span></a>
          </div>
        </div>
        <div className="heroVisual" aria-hidden="true">
          <img
            className="heroIllustration"
            src="/hero-anastasia-cat.png"
            alt=""
          />
        </div>
      </section>

      <section className="about section" id="about">
        <div className="portrait">
          <div className="portraitShape">
            <img src="/about-mat1-manual.png" alt="Учебное пособие Balanced Body Mat 1" />
          </div>
        </div>
        <div className="aboutCopy">
          <h2>Обо мне</h2>
          <div className="aboutStory">
            <p>Привет, я Настя. Я работаю в IT и много времени провожу за компьютером, поэтому хорошо знаю, как к концу рабочего дня устают шея и поясница. Тело становится замороженным и просит движения.</p>
            <p>Чтобы бороться с этим состоянием, я пошла на пилатес. И мне настолько понравился эффект, что я решила стать инструктором и делиться методом с другими.</p>
          </div>
          <div className="credential">
            <a href="https://www.pilates.com/pilates-certification/" target="_blank" rel="noreferrer">Balanced Body® <span className="externalArrow" aria-hidden="true">{"\u2197\uFE0E"}</span></a>
            <p>Обучение по программе Mat Pilates, 2026</p>
          </div>
          <div className="studyList">
            <p><b>Mat 1</b><span>базовый пилатес на мате</span></p>
            <p><b>Mat 2</b><span>пилатес среднего и продвинутого уровня</span></p>
            <p><b>Mat 3</b><span>пилатес с малым оборудованием: мяч, кольцо, ролл, фитнес-резинки</span></p>
            <p><b>Movement Principles</b><span>принципы движения и адаптация упражнений</span></p>
          </div>
        </div>
      </section>

      <section className="intro section" id="method">
        <div>
          <h2>Мой подход — плавные занятия с понятной структурой</h2>
        </div>
        <p className="largeText">
          Упражнения сгруппированы по исходному положению, чтобы занятие проходило
          последовательно, без лишней суеты и постоянных переходов.
        </p>
      </section>

      <section className="benefits section">
        {benefits.map((item) => (
          <article className="benefit" key={item.number}>
            <span className="benefitNumber">{item.number}</span>
            <div className="lineIcon" aria-hidden="true"><i /></div>
            <h3>{item.title}</h3>
            <p>{item.text}</p>
          </article>
        ))}
      </section>

      <section className="classes section" id="classes">
        <div className="classesLead">
          <div className="sectionHeading scheduleInfo">
            <h2>Расписание и цены</h2>
            <p>Занятия проходят два раза в неделю: по вторникам и субботам. Участие бесплатное — нужен только коврик, Google Meet и час свободного времени.</p>
            <p className="supportCopy">Если занятия вам нравятся, вы можете поддержать меня и угостить кофе через Buy Me a Coffee. <a className="textLink supportButton" href="https://buymeacoffee.com/pilates_by_anastasia" target="_blank" rel="noreferrer">Угостить кофе <span className="externalArrow" aria-hidden="true">{"\u2197\uFE0E"}</span></a></p>
          </div>
        </div>
        <div className="priceGrid">
          {classes.map((item) => (
            <article className={`priceCard ${item.featured ? "featured" : ""}`} key={item.name}>
              <h3>{item.name}</h3>
              <p className="price scheduleTime">{item.price}</p>
              <p className="priceNote">{item.note}</p>
              <ul>
                {item.features.map((feature) => <li key={feature}>✓ {feature}</li>)}
              </ul>
              <a href="#booking">Записаться <span>→</span></a>
            </article>
          ))}
        </div>
      </section>

      <BookingSection />

      <footer>
        <div className="footerBrand">
          <a className="brand" href="#top"><BrandMark /><span>Pilates by Anastasia</span></a>
          <p>Мягкая сила.<br />Осознанное движение.</p>
        </div>
        <div className="footerLinks">
          <div>
            <h4>Запись на занятия</h4>
            <a href="#email-booking">На сайте</a>
            <a href="https://t.me/PilatesByAnastasiaBot?start=booking">В Telegram <span className="externalArrow" aria-hidden="true">{"\u2197\uFE0E"}</span></a>
          </div>
          <div>
            <h4>Полезные ссылки</h4>
            <a href="https://buymeacoffee.com/pilates_by_anastasia" target="_blank" rel="noreferrer">Угостить инструктора кофе <span className="externalArrow" aria-hidden="true">{"\u2197\uFE0E"}</span></a>
            <a href="/privacy">Политика конфиденциальности</a>
          </div>
        </div>
      </footer>
    </main>
  );
}
