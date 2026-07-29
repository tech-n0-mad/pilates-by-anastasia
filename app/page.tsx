"use client";

import { useMemo, useState } from "react";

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
    text: "Нужны только коврик, спокойное место и Zoom. Дополнительное оборудование подключаем постепенно и по желанию.",
  },
];

const prices = [
  {
    name: "Первое знакомство",
    price: "35 zł",
    note: "групповое занятие · 50 минут",
    features: ["Знакомство с базовыми принципами", "Проверка техники", "Подходит новичкам"],
  },
  {
    name: "Месяц в движении",
    price: "189 zł",
    note: "4 групповых занятия",
    features: ["Группа до 8 человек", "Выбор уровня", "Записи на 7 дней"],
    featured: true,
  },
  {
    name: "Индивидуально",
    price: "120 zł",
    note: "персональное занятие · 55 минут",
    features: ["Персональная программа", "Разбор целей", "Гибкое расписание"],
  },
];

const slots = [
  { day: "ПН", date: "03", time: "19:00", level: "Мягкий старт" },
  { day: "СР", date: "05", time: "09:00", level: "Продолжающие" },
  { day: "ЧТ", date: "06", time: "19:00", level: "Мягкий старт" },
  { day: "СБ", date: "08", time: "11:00", level: "Все уровни" },
];

export default function Home() {
  const [selectedSlot, setSelectedSlot] = useState(0);
  const [submitted, setSubmitted] = useState(false);
  const selected = useMemo(() => slots[selectedSlot], [selectedSlot]);

  return (
    <main>
      <header className="nav">
        <a className="brand" href="#top" aria-label="Lina Mat Pilates — на главную">
          <span className="brandMark">L</span>
          <span>Lina Mat Pilates</span>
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
            Осознанные занятия пилатесом на мате в Zoom — с вниманием к вашему телу,
            уровню и ритму жизни.
          </p>
          <div className="heroActions">
            <a className="button primary" href="#booking">Выбрать занятие <span>↗</span></a>
            <a className="textLink" href="#method">Узнать о подходе <span>↓</span></a>
          </div>
        </div>
        <div className="heroVisual" aria-hidden="true">
          <div className="sun" />
          <div className="arch archOne" />
          <div className="arch archTwo" />
          <div className="mat">
            <span className="matLine" />
          </div>
          <p className="visualNote">пространство<br />для себя</p>
        </div>
        <div className="heroFoot">
          <span>● В прямом эфире</span>
          <span>50–55 минут</span>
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
        <div className="portrait" aria-label="Место для фотографии инструктора">
          <div className="portraitShape"><span>ваше фото</span></div>
          <p>Краков · онлайн по всему миру</p>
        </div>
        <div className="aboutCopy">
          <p className="eyebrow">ВАШ ИНСТРУКТОР</p>
          <h2>Лина — рядом,<br />пока вы движетесь</h2>
          <p className="largeText">
            Я создаю спокойное пространство, где можно знакомиться со своим телом
            без давления и двигаться в своём темпе.
          </p>
          <div className="credential">
            <span>Balanced Body®</span>
            <p>Пройдены три этапа подготовки по работе на мате, включая занятия со всеми типами малого оборудования.</p>
          </div>
          <p className="demoNote">Имя и фотография используются как временный контент учебной версии.</p>
        </div>
      </section>

      <section className="classes section" id="classes">
        <div className="sectionHeading">
          <p className="eyebrow">ФОРМАТЫ ЗАНЯТИЙ</p>
          <h2>Выберите свой ритм</h2>
          <p>Демонстрационные тарифы — их легко заменить перед запуском.</p>
        </div>
        <div className="priceGrid">
          {prices.map((price) => (
            <article className={`priceCard ${price.featured ? "featured" : ""}`} key={price.name}>
              {price.featured && <span className="badge">ПОПУЛЯРНЫЙ ВЫБОР</span>}
              <h3>{price.name}</h3>
              <p className="price">{price.price}</p>
              <p className="priceNote">{price.note}</p>
              <ul>
                {price.features.map((feature) => <li key={feature}>✓ {feature}</li>)}
              </ul>
              <a href="#booking">Выбрать <span>→</span></a>
            </article>
          ))}
        </div>
      </section>

      <section className="booking section" id="booking">
        <div className="bookingIntro">
          <p className="eyebrow">БЛИЖАЙШИЕ ЗАНЯТИЯ</p>
          <h2>Найдите время<br />для себя</h2>
          <p>Выберите подходящее занятие и оставьте контакт. Ссылка на Zoom придёт после подтверждения записи.</p>
          <span className="timezone">Часовой пояс: Europe/Warsaw</span>
        </div>
        <div className="calendar">
          <div className="calendarHead">
            <button type="button" aria-label="Предыдущая неделя">←</button>
            <strong>3–9 августа</strong>
            <button type="button" aria-label="Следующая неделя">→</button>
          </div>
          <div className="slotGrid">
            {slots.map((slot, index) => (
              <button
                type="button"
                className={`slot ${selectedSlot === index ? "selected" : ""}`}
                onClick={() => { setSelectedSlot(index); setSubmitted(false); }}
                key={`${slot.day}-${slot.time}`}
              >
                <span>{slot.day}</span>
                <strong>{slot.date}</strong>
                <b>{slot.time}</b>
                <small>{slot.level}</small>
              </button>
            ))}
          </div>
          <form
            className="bookingForm"
            onSubmit={(event) => {
              event.preventDefault();
              setSubmitted(true);
            }}
          >
            <p>Вы выбрали: <strong>{selected.day}, {selected.date} августа · {selected.time}</strong></p>
            <label>
              <span>Ваше имя</span>
              <input required name="name" placeholder="Как к вам обращаться?" />
            </label>
            <label>
              <span>Email или Telegram</span>
              <input required name="contact" placeholder="Для подтверждения записи" />
            </label>
            <button className="button dark" type="submit">Записаться на занятие <span>↗</span></button>
            {submitted && (
              <p className="success" role="status">
                Спасибо! Это демо-форма — в рабочей версии здесь появится подтверждение и ссылка на Zoom.
              </p>
            )}
          </form>
        </div>
      </section>

      <footer>
        <div className="footerBrand">
          <a className="brand" href="#top"><span className="brandMark">L</span><span>Lina Mat Pilates</span></a>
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
          <a href="mailto:hello@example.com">hello@example.com</a>
          <a href="#booking">Telegram</a>
          <a href="#booking">Instagram</a>
        </div>
        <p className="copyright">© 2026 Lina Mat Pilates · Учебная версия</p>
      </footer>
    </main>
  );
}
