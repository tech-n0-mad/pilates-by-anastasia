"use client";

import BookingSection from "./BookingSection";

const benefits = [
  {
    number: "01",
    title: "Точно под ваш уровень",
    text: "Два понятных маршрута: мягкий старт для новичков и осознанная прогрессия для тех, кто уже знаком с пилатесом.",
  },
  {
    number: "02",
    title: "Внимание к деталям",
    text: "Небольшие группы помогают видеть технику каждого, а ясные подсказки — двигаться уверенно даже через экран.",
  },
  {
    number: "03",
    title: "Практика дома",
    text: "Нужны только коврик, спокойное место и Google Meet. Дополнительное оборудование подключаем постепенно и по желанию.",
  },
];

const classes = [
  {
    name: "Мягкий старт",
    price: "Вторник · 19:00",
    note: "по времени Кракова · 60 минут",
    features: ["Для начинающих", "Акцент на осанку", "Подойдёт тем, кто много работает за компьютером"],
    featured: true,
  },
  {
    name: "Всё тело",
    price: "Суббота · 09:00",
    note: "по времени Кракова · 60 минут",
    features: ["Для продолжающих", "Подходит после йоги или силовых тренировок", "Более интенсивная практика для всего тела"],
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
        <a className="brand" href="#top" aria-label="Pilates by Anastasia — на главную">
          <BrandMark />
          <span>Pilates by Anastasia</span>
        </a>
        <nav aria-label="Основная навигация">
          <a href="#method">Подход</a>
          <a href="#classes">Занятия</a>
          <a href="#about">Обо мне</a>
        </nav>
        <a className="navCta" href="#booking">Записаться</a>
      </header>

      <section className="hero" id="top">
        <div className="heroGlow" />
        <div className="heroCopy">
          <p className="eyebrow">ПИЛАТЕС ОНЛАЙН · КРАКОВ</p>
          <h1>Движение, в котором<br />легко быть собой</h1>
          <p className="heroText">
            Осознанные занятия пилатесом на мате в Google Meet — с вниманием к вашему телу,
            уровню и ритму жизни.
          </p>
          <div className="heroActions">
            <a className="button primary" href="/api/telegram/start">Записаться в Telegram <span>↗</span></a>
            <a className="textLink" href="#method">Узнать о подходе <span>↓</span></a>
          </div>
        </div>
        <div className="heroVisual" aria-hidden="true">
          <img
            className="heroIllustration"
            src="/hero-shoulder-bridge.png"
            alt=""
          />
          <p className="visualNote">пространство<br />для себя</p>
        </div>
        <div className="heroFoot">
          <span>● В прямом эфире</span>
          <span>60 минут</span>
          <span>RU</span>
        </div>
      </section>

      <section className="intro section" id="method">
        <div>
          <p className="eyebrow">НЕ ПРО «ИДЕАЛЬНО»</p>
          <h2>Практика, которая<br />подстраивается под вас</h2>
        </div>
        <p className="largeText">
          Пилатес помогает лучше чувствовать тело, двигаться свободнее и находить
          опору — без спешки и сравнения с другими.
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

      <section className="about section" id="about">
        <div className="portrait">
          <div className="portraitShape">
            <img src="/photo_2026-03-17_21-53-58.jpg" alt="Анастасия, инструктор по Mat Pilates, на коврике" />
          </div>
          <p>Краков · онлайн по всему миру</p>
        </div>
        <div className="aboutCopy">
          <p className="eyebrow">ВАШ ИНСТРУКТОР</p>
          <h2>Привет! Я Настя</h2>
          <p className="largeText">
            Я инструктор по Mat Pilates. Сейчас провожу бесплатные онлайн-занятия
            для друзей и знакомых, чтобы наработать практику.
          </p>
          <div className="credential">
            <a href="https://www.pilates.com/pilates-certification/" target="_blank" rel="noreferrer">Balanced Body® ↗</a>
            <p>Прошла обучение в одной из известных и авторитетных школ пилатеса.</p>
          </div>
          <div className="studyList">
            <p><b>Mat 1</b><span>базовый пилатес на мате</span></p>
            <p><b>Mat 2</b><span>продвинутый пилатес на мате</span></p>
            <p><b>Mat 3</b><span>мяч, ролл, резинки и кольцо</span></p>
            <p><b>Movement Principles</b><span>принципы движения и адаптация упражнений</span></p>
          </div>
        </div>
      </section>

      <section className="classes section" id="classes">
        <div className="sectionHeading">
          <p className="eyebrow">ГРУППОВЫЕ ЗАНЯТИЯ</p>
          <h2>Два уровня практики</h2>
          <p>Пока занятия бесплатные. Всё, что понадобится, — коврик, Google Meet и один свободный час.</p>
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
              <a href="#booking">Записаться бесплатно <span>→</span></a>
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
        <div>
          <h4>Навигация</h4>
          <a href="#method">Подход</a>
          <a href="#classes">Занятия и цены</a>
          <a href="#booking">Расписание</a>
        </div>
        <div>
          <h4>Связаться</h4>
          <a href="#email-booking">Email-запись</a>
          <a href="/api/telegram/start">Telegram</a>
          <a href="#booking">Instagram</a>
        </div>
        <p className="copyright">© 2026 Pilates by Anastasia · Учебная версия</p>
      </footer>
    </main>
  );
}
