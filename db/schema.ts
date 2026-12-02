import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const telegramLanguagePreferences = sqliteTable("telegram_language_preferences", {
  userId: text("user_id").primaryKey().notNull(),
  locale: text("locale", { enum: ["en", "ru"] }).notNull(),
});

export const classSessions = sqliteTable(
  "class_sessions",
  {
    id: text("id").primaryKey(),
    classDate: text("class_date").notNull(),
    classType: text("class_type", { enum: ["beginner", "experienced"] }).notNull(),
    classTime: text("class_time").notNull(),
    timezone: text("timezone").notNull().default("Europe/Warsaw"),
    status: text("status", { enum: ["scheduled", "cancelled"] }).notNull().default("scheduled"),
    cancellationNote: text("cancellation_note"),
    cancelledAt: integer("cancelled_at"),
    googleCalendarEventId: text("google_calendar_event_id"),
    googleCalendarHtmlLink: text("google_calendar_html_link"),
    meetUrl: text("meet_url"),
    calendarSyncStatus: text("calendar_sync_status", {
      enum: ["pending", "synced", "error"],
    }).notNull().default("pending"),
    calendarLastError: text("calendar_last_error"),
    calendarSyncedAt: integer("calendar_synced_at"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    uniqueIndex("class_sessions_date_type_unique").on(table.classDate, table.classType),
    index("class_sessions_date_idx").on(table.classDate),
    index("class_sessions_status_idx").on(table.status),
    index("class_sessions_calendar_sync_idx").on(table.calendarSyncStatus),
  ],
);

export const bookings = sqliteTable(
  "bookings",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id").references(() => classSessions.id),
    identityKey: text("identity_key").notNull(),
    source: text("source", { enum: ["email", "telegram"] }).notNull(),
    notificationLocale: text("notification_locale", { enum: ["en", "ru"] }).notNull().default("en"),
    attendeeName: text("attendee_name").notNull(),
    attendeeEmail: text("attendee_email"),
    telegramUserId: text("telegram_user_id"),
    telegramChatId: text("telegram_chat_id"),
    classDate: text("class_date").notNull(),
    classType: text("class_type", { enum: ["beginner", "experienced"] }).notNull(),
    classTime: text("class_time").notNull(),
    timezone: text("timezone").notNull().default("Europe/Warsaw"),
    status: text("status", { enum: ["booked", "cancelled"] }).notNull().default("booked"),
    cancellationKind: text("cancellation_kind", {
      enum: ["participant", "admin", "class"],
    }),
    attendanceStatus: text("attendance_status", {
      enum: ["unmarked", "attended", "no_show"],
    }).notNull().default("unmarked"),
    attendanceMarkedAt: integer("attendance_marked_at"),
    cancellationNonceHash: text("cancellation_nonce_hash").notNull(),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    cancelledAt: integer("cancelled_at"),
  },
  (table) => [
    uniqueIndex("bookings_identity_class_unique").on(
      table.identityKey,
      table.classDate,
      table.classType,
    ),
    index("bookings_class_date_idx").on(table.classDate),
    index("bookings_session_idx").on(table.sessionId),
    index("bookings_status_idx").on(table.status),
    index("bookings_attendance_idx").on(table.attendanceStatus),
  ],
);

export const notificationOutbox = sqliteTable(
  "notification_outbox",
  {
    id: text("id").primaryKey(),
    bookingId: text("booking_id").references(() => bookings.id, { onDelete: "cascade" }),
    channel: text("channel", { enum: ["email", "telegram"] }).notNull(),
    recipient: text("recipient").notNull(),
    template: text("template", {
      enum: [
        "booking_confirmation",
        "booking_reminder",
        "booking_cancellation",
        "class_cancellation",
        "admin_booking",
        "admin_cancellation",
      ],
    }).notNull(),
    payload: text("payload").notNull(),
    status: text("status", { enum: ["pending", "processing", "sent", "failed"] })
      .notNull()
      .default("pending"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: integer("next_attempt_at").notNull(),
    lastError: text("last_error"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    sentAt: integer("sent_at"),
  },
  (table) => [
    index("notification_outbox_dispatch_idx").on(
      table.status,
      table.nextAttemptAt,
    ),
    index("notification_outbox_booking_idx").on(table.bookingId),
  ],
);

export const bookingRateLimits = sqliteTable(
  "booking_rate_limits",
  {
    key: text("key").primaryKey(),
    windowStartedAt: integer("window_started_at").notNull(),
    attempts: integer("attempts").notNull().default(0),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [index("booking_rate_limits_updated_idx").on(table.updatedAt)],
);

export const systemJobs = sqliteTable(
  "system_jobs",
  {
    name: text("name").primaryKey(),
    status: text("status", { enum: ["ok", "error", "skipped"] }).notNull(),
    lastRunAt: integer("last_run_at").notNull(),
    durationMs: integer("duration_ms").notNull(),
    summary: text("summary"),
    lastError: text("last_error"),
  },
);
