# Pilates by Anastasia — instructions for AI agents

## Project and content

Pilates by Anastasia is a bilingual website for online Mat Pilates classes. English is the default language and Russian is available at `/ru`. Keep public translations in typed dictionaries with contextual keys.

- The instructor is Anastasia (Nastya), based in Kraków. Classes take place online via Google Meet.
- Anastasia completed Balanced Body training in Mat 1 (mat fundamentals), Mat 2 (advanced mat exercises), Mat 3 (ball, roller, resistance bands and ring), and Movement Principles (movement principles, preparation for exercise and adaptations).
- She currently teaches free online classes for friends and acquaintances to gain practical experience.
- Healthy Back runs on Tuesdays at 19:00 and Full Body on Saturdays at 09:00, Kraków time. Both welcome all levels, last 60 minutes and require a mat.
- Read each class's teaching language from the schedule configuration and display it on class and slot cards. Keep general public copy and metadata inclusive of both languages and all levels.
- Use only confirmed qualifications and biographical details. Do not invent medical claims, testimonials, partners, clients or outcomes. Clearly label temporary demonstration data.

## Visual style

Use a calm, friendly, professional voice that beginners can understand. Preserve the minimalist editorial design, readable type, accessible contrast and cream, warm peach, muted sage and deep green palette.

- Keep the header sticky. The text brand `Pilates / by Anastasia` links to the top of the page.
- Show `public/hero-shoulder-bridge-2.png` in a 1:1 arched frame and `public/about-mat1-manual.png` in a softly rounded rectangle. Preserve their frames and intentional cropping.
- Use `public/shoulder-bridge-logo.png` for both the logo and favicon, `public/og-en.png` for the default English link preview and `public/og.png` for Russian. Replace or regenerate brand assets only on explicit request.
- Give the primary action a dark green background, white text and softly rounded corners. Use a quieter text link with an arrow and a hover underline for secondary actions.

## Scheduling and bookings

- Show available Tuesdays and Saturdays over the next 30 days. Keep navigation arrows functional and disable them at the range boundaries. Always display `Europe/Warsaw`. Booking closes one hour before class.
- Telegram and the alternative email form share D1, the notification outbox and the protected admin area. Rebooking the same active slot through the same profile must not create another booking or admin notification.
- Admins manage individual sessions and can cancel a whole class with an optional explanation. Keep cancelled sessions visible in the public schedule and disable booking through both channels.
- After class, admins can mark an active booking as attended or absent, or leave it unmarked. Focus past session pages on participants and attendance. Hide Calendar and Meet there. Keep email and Telegram profiles separate in participant history.

## Integrations and automation

- D1 and the admin area are authoritative. Changes flow from the site to Google Calendar. Manual Calendar edits do not update the site.
- Calendar creates a separate 60-minute event with a unique Google Meet link for each session. Keep `MEET_TUESDAY_URL` and `MEET_SATURDAY_URL` as fallbacks. Verify Sites configuration before describing Gmail, Telegram or Meet as active.
- The Telegram bot uses menu commands and inline buttons. Give guidance for unknown text and remove attachments from private chats. Preserve the schedule, My Bookings, class details, Meet, personal calendar and two-step cancellation flow unless a change is agreed.
- GitHub Actions syncs the next 35 days of Calendar events daily, processes pre-class reminders and runs weekly retention cleanup. Delivery failures appear in the admin log. The transactional outbox retries temporary email and Telegram failures.

## Publication

- The preferred slug is `pilates-by-anastasia`. Agree any new slug with the user first.
- Obtain explicit permission before deleting or archiving earlier sites, versions or publications.
- Before changing access, state whether the site will be public or private. Public access includes anyone with the link and Open Graph crawlers.
- Keep project identifiers, tokens, passwords and other secrets in their designated settings.

## Development and verification

- Preserve the React/Next.js architecture and Sites configuration. Retain the package manager, lockfile and directory structure unless a change is necessary.
- Run `npm test` after changes. It builds the project and then runs Node tests that include source checks and behavioral scenarios with isolated data. Verification of the deployed site and live integrations requires separate checks. Run `npm run lint` as needed.
- Check responsive layout, semantic markup, field labels, keyboard navigation and `prefers-reduced-motion`. Keep buttons, anchors and schedule controls functional.
- Prefer existing project facilities over new dependencies. Inspect the implementation first and reuse its components and styles.

## User story workflow

- Start each `US-xxx` in a separate `codex/us-xxx-...` branch from current `main`. A separate worktree can isolate the checkout. Write new stories in English.
- Wait for a successful `npm test` and review the final diff before committing. Include one entry in `CHANGELOG.md` with the story ID and a short description of the outcome for the user.
- Collect the story and any fixes found before pushing into one commit. Rewrite published branch history only with explicit permission.
- After local verification, push the story branch to `origin` and open a PR against `main`. After review, use **FF Merge** with the exact reviewed PR SHA as described in [Operations](docs/OPERATIONS.md). Push directly to `main` only on explicit user instruction.
- Preserve unrelated user changes. Destructive Git operations and removal of materials require an explicit request.
- In the final report, briefly describe the changes, verification and publication destination.
