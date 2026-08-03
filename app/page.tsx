"use client";

import BookingSection from "./BookingSection";

const benefits = [
  {
    number: "01",
    title: "Под ваш уровень",
    text: <>
      У каждого упражнения есть несколько вариантов.<br />
      Можно начать с основ и постепенно добавлять сложность.
    </>,
  },
  {
    number: "02",
    title: "Внимание к технике",
    text: <>
      Я подробно объясняю движения и подсказываю,<br />
      на что обратить внимание. Инструкции чёткие,<br />
      поэтому не нужно постоянно смотреть на экран.
    </>,
  },
  {
    number: "03",
    title: "Плавный флоу",
    text: <>
      Одно движение естественно переходит в другое,<br />
      поэтому тренировки комфортны и при этом эффективны.
    </>,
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
        <a className="brand navBrand" href="#top" aria-label="Pilates by Anastasia — на главную">
          <span className="brandWord">Pilates</span>
          <span className="brandBy">by Anastasia</span>
        </a>
        <nav aria-label="Основная навигация">
          <a href="#about">Обо мне</a>
          <a href="#method">Мой подход</a>
          <a href="#classes">Расписание и цены</a>
        </nav>
        <a className="navCta" href="#booking">Записаться</a>
      </header>

      <section className="hero" id="top">
        <div className="heroGlow" />
        <div className="heroCopy">
          <p className="eyebrow">ПИЛАТЕС НА МАТЕ · ОНЛАЙН И В КРАКОВЕ</p>
          <h1>Движение, которое<br />помогает чувствовать<br />себя лучше</h1>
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
            src="/hero-shoulder-bridge.png"
            alt=""
          />
        </div>
        <div className="heroFoot">
          <span>60 минут</span>
          <span>Нужен только коврик</span>
        </div>
      </section>

      <section className="about section" id="about">
        <div className="portrait">
          <div className="portraitShape">
            <img src="/photo_2026-03-17_21-53-58.jpg" alt="Анастасия, инструктор по Mat Pilates, на коврике" />
          </div>
        </div>
        <div className="aboutCopy">
          <h2>Обо мне</h2>
          <div className="aboutStory">
            <p>Привет, я Настя. Я работаю в IT и много времени провожу за компьютером, поэтому хорошо знаю, как к концу рабочего дня устают шея и поясница. Тело становится замороженным и просит движения.</p>
            <p>Чтобы бороться с этим состоянием, я пошла на пилатес. И мне настолько понравился эффект, что я решила стать инструктором и делиться методом с другими. Я прошла обучение в школе Balanced Body и теперь веду занятия — онлайн и в Кракове.</p>
          </div>
          <div className="credential">
            <a href="https://www.pilates.com/pilates-certification/" target="_blank" rel="noreferrer">Balanced Body® ↗</a>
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
        <div className="sectionHeading">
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
        <div className="footerActions">
          <p className="eyebrow">ЗАПИСЬ НА ЗАНЯТИЕ</p>
          <a href="/api/telegram/start">Через Telegram ↗</a>
          <a href="#email-booking">Через email ↓</a>
          <a href="/privacy">Данные и конфиденциальность</a>
        </div>
        <p className="copyright">© 2026 Pilates by Anastasia · Учебная версия</p>
      </footer>
    </main>
  );
}
