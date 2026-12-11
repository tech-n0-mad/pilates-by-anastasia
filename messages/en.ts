export const en = {
  metadata: {
    title: "Pilates by Anastasia — Online Mat Pilates",
    description: "Free online Mat Pilates classes with Anastasia on Google Meet.",
  },
  home: {
    nav: { home: "Pilates by Anastasia — home", main: "Main navigation", languages: "Site language", about: "About me", approach: "My approach", classes: "Schedule and pricing", book: "Book a class" },
    hero: { eyebrow: "MAT PILATES · ONLINE", title: "Movement that helps you feel better", text: "Smooth, structured Pilates classes for people who spend a lot of time at a computer.", approach: "Explore my approach", imageAlt: "Illustration of a Pilates shoulder bridge with one leg raised" },
    about: {
      title: "About me", image: "Balanced Body Mat 1 training manual",
      story: ["Hi, I’m Anastasia. I work in IT and spend a lot of time at a computer, so I know how tired your neck and lower back can feel at the end of the day. Your body feels stiff and wants to move.", "I took up Pilates to feel better after those long days. I enjoyed it so much that I decided to become an instructor and share the method with others."],
      credential: "Mat Pilates training, 2026",
      modules: ["Fundamentals of Mat Pilates", "Intermediate and advanced Mat Pilates", "Mat Pilates with small props: ball, ring, roller and resistance bands", "Movement principles and exercise adaptations"],
    },
    method: { title: "My approach: smooth, structured classes", text: "Exercises are grouped to make good use of class time, with a steady pace and fewer transitions." },
    benefits: {
      level: { title: "At your level", text: "There are several ways to do each exercise. Start with the basics and build up gradually." },
      technique: { title: "Attention to technique", text: "I explain the movements and what to focus on, so you won’t have to keep looking at the screen." },
      flow: { title: "Smooth flow", text: "One movement leads naturally into the next, so the class feels comfortable and effective." },
    },
    classes: {
      title: "Schedule and pricing", text: "Classes run twice a week, on Tuesdays and Saturdays. Each class is free and lasts 60 minutes. To join, all you need is a mat and access to Google Meet.",
      support: "If you enjoy the classes, you can support me through Buy Me a Coffee.", coffee: "Buy me a coffee", duration: "60 minutes",
      features: {
        beginner: ["All levels", "Focus on back strength and mobility", "Ideal if you spend a lot of time at a computer"],
        experienced: ["All levels", "Build strength", "A more challenging session if you’ve done yoga or strength training"],
      },
    },
    footer: { tagline: ["Gentle strength.", "Mindful movement."], booking: "Book a class", website: "On the website", telegram: "On Telegram", links: "Useful links", coffee: "Buy your instructor a coffee", privacy: "Privacy policy" },
  },
  schedule: {
    names: { beginner: "Healthy Back", experienced: "Full Body" },
    languages: { en: "Taught in English", ru: "Taught in Russian" },
    upcoming: "Next 30 days", previous: "Earlier dates", next: "Later dates",
    slot: { cancelled: "Class cancelled", level: "All levels" },
  },
  booking: {
    title: "Choose a time that works for you",
    intro: "Book here or through the Telegram bot. You’ll receive a meeting link automatically.",
    telegram: "Book on Telegram", selected: "You selected:",
    cancelled: { title: "This class has been cancelled", text: "Choose another available date in the schedule." },
    form: { name: "Your name", namePlaceholder: "What should I call you?", email: "Email address", emailPlaceholder: "We’ll send the class link to this address", website: "Website", consent: "I agree to the use of my name and email to organize the class and send related notifications.", sending: "Booking…", submit: "Book a class" },
    results: { duplicate: "You’re already booked for this class.", confirmed: "Booking confirmed. Details will arrive by email shortly.", fallback: "Booking confirmed." },
    errors: {
      rateLimited: "Too many attempts. Please wait and try again.", captcha: "Please confirm that you’re not a robot and try again.",
      consent: "You need to agree to the use of your data to book a class.", invalidForm: "Please check the form details.",
      invalidName: "Please enter your name.", invalidEmail: "Please enter a valid email address.",
      unavailable: "This class isn’t open for booking.", cancelled: "This class has been cancelled.", notConfigured: "Booking is not available yet.",
      failed: "Unable to book the class. Please try again.",
    },
  },
  privacy: {
    metadataTitle: "Privacy and booking data — Pilates by Anastasia",
    description: "How Pilates by Anastasia uses and stores booking data and how to request deletion.",
    eyebrow: "PRIVACY", title: "Privacy and booking data",
    intro: "When you book, we store your name, the class you chose, and a way to contact you: your email address or a technical Telegram identifier. We use this information only for confirmations, reminders, cancellations, and scheduling.",
    providers: { title: "Third-party services", text: "Emails are sent through Gmail, messages through Telegram, and class links are created in Google Calendar. Participants aren’t added as guests to the instructor’s calendar." },
    retention: { title: "Retention and deletion", text: "Booking and notification delivery history are kept for up to 12 months to organize classes and investigate errors, then deleted. To request earlier deletion, write to anastasiapilatesstudio@gmail.com from the email address you used to book." },
    protection: { title: "Form protection", text: "The booking form limits how often it can be submitted and checks for automated submissions when Turnstile is enabled. We don’t use your data for advertising or sell it." },
  },
  cancellation: {
    metadataTitle: "Cancel a booking — Pilates by Anastasia", return: "Back to the schedule", submit: "Confirm cancellation",
    confirm: { title: "Cancel this booking?", text: "Confirm the cancellation. This can’t be undone, but you can book again." },
    invalid: { title: "This link is invalid", text: "The link may have expired or already been used. Check your most recent confirmation email." },
    cancelled: { title: "Booking cancelled", text: "Your booking has been cancelled. We hope to see you another time." },
    closed: { title: "Self-service cancellation is closed", text: "Self-service cancellation closes one hour before class." },
    already_cancelled: { title: "Booking already cancelled", text: "This link has already been used. You don’t need to do anything else." },
  },
};
