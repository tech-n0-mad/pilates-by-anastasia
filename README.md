# Pilates by Anastasia

A bilingual website for Anastasia's free online Mat Pilates classes on Google Meet. The English site is at `/` and the Russian site at `/ru`. The app uses vinext, React/Next.js, Cloudflare D1 and OpenAI Sites.

## Classes and bookings

Healthy Back runs on Tuesdays at 19:00 and Full Body on Saturdays at 09:00 (`Europe/Warsaw`). Both classes welcome all levels, last 60 minutes and require a mat. Class and slot cards show the teaching language from the schedule configuration.

The public schedule covers the next 30 days. Booking closes one hour before class. Participants book through Telegram or an email form. Both write to D1. A repeated booking for the same active session and profile returns the existing booking without sending a second admin notification. Cancelled sessions remain visible with booking disabled.

## Local development

Use Node.js 22.13.0 or later. Install dependencies with `npm ci`, copy [the environment example](.env.example) to `.env.local`, configure the integrations you need and run `npm run dev`. Keep local credentials out of Git.

| Command | Purpose |
| --- | --- |
| `npm test` | Build and run the test suite |
| `npm run lint` | Run ESLint |
| `npm run build` | Build with vinext |
| `npm run db:generate` | Generate D1 migration files |
| `npm run google:connect` | Obtain a refresh token for Gmail and Calendar |
| `npm run telegram:webhook` | Register the Telegram webhook URL and secret |

## Notifications and Telegram

Set `NOTIFICATION_PROVIDER` to `gmail` for Gmail API delivery or `resend` for Resend. Configure credentials for the selected provider. The app saves the booking before delivery. The outbox retries temporary failures, and admins can retry from the delivery log. When an admin cancels a class, each participant receives a notification through their booking channel.

The bot uses inline buttons and menu commands. Starting the bot or opening the booking link shows upcoming bookable sessions in the website's rolling 30-day window (Europe/Warsaw). The menu supports `/schedule`, `/bookings`, `/about`, `/help` and `/language`. The bot defaults to English and remembers the participant's language choice. Participants can open Meet, add a session to a personal calendar, view upcoming bookings and cancel in two steps. The bot gives guidance for unknown text and removes attachments from private chats.

Before running `npm run telegram:webhook`, set `APP_BASE_URL` to the publicly reachable HTTPS address of the target environment and supply its `TELEGRAM_BOT_TOKEN` and `TELEGRAM_WEBHOOK_SECRET`. The script registers `/api/telegram/webhook` at that address. The localhost value in the example is for local development. Set `TELEGRAM_CHANNEL_URL` for the public channel link. Register the webhook again after changing the bot token, site URL or webhook secret. Registration from admin settings also configures the bot's commands.

## Google Calendar and Meet

D1 and the admin area are authoritative. The site creates a separate 60-minute instructor event and requests a unique Meet link for each class. Manual edits in Google Calendar do not flow back to the site. The app sends confirmations and reminders itself. The bot offers a personal Google Calendar link in the current bot language. Booking emails use the language saved with the booking and can also include a protected iCalendar download.

1. Enable the Google Calendar API in the OAuth client project. Enable the Gmail API there as well if Gmail will deliver notifications.
2. Create a dedicated `Pilates by Anastasia` calendar owned by the project account and copy its Calendar ID.
3. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in the local `.env.local` file. Run `npm run google:connect`, open the printed authorization URL and grant consent with the calendar owner account. Store the resulting `GOOGLE_REFRESH_TOKEN` and the matching client credentials in the target environment. The script requests the `gmail.send` and `calendar.events.owned` scopes.
4. Configure `GOOGLE_CALENDAR_ID`, keep `CALENDAR_ENABLED=false` and run a manual sync from admin settings.
5. Verify the events and their Meet links, then set `CALENDAR_ENABLED=true` to enable scheduled sync and use session-specific links.

Daily sync covers the next 35 days. When Calendar is disabled or a session link is unavailable, the app uses the configured `MEET_TUESDAY_URL` or `MEET_SATURDAY_URL` fallback.

## Administration

ChatGPT sign-in and the `ADMIN_EMAIL` check protect the admin area. Admins can review a class's participants, send reminders and cancel a whole session with an optional explanation. After a class ends, its page focuses on participants and lets admins update attendance without reloading. Active bookings can be unmarked, attended or absent. Email and Telegram profiles have separate attendance histories. Cancelled bookings do not count as absences.

GitHub Actions calls protected endpoints for daily Calendar sync, pre-class reminders and weekly retention cleanup. Calendar errors appear in settings and on the class page. The delivery log lists email and Telegram failures. See the [operations guide](docs/OPERATIONS.md) for troubleshooting, backups and the PR merge procedure.

## Configuration and deployment

See [the environment example](.env.example) for settings. Configure production credentials in Sites. Keep OAuth client secrets, refresh tokens, bot tokens, `CRON_SECRET` and `CANCEL_TOKEN_SECRET` out of Git. Configure non-secret settings such as `TELEGRAM_CHANNEL_URL`, `CALENDAR_ENABLED` and `GOOGLE_CALENDAR_ID` in Sites as well.

Review changes, commit them and save a Sites version before publishing with explicit approval. Changes to the slug, access, environment settings and user data require separate agreement. The source repository, D1 data and Sites secrets have separate backup requirements.
