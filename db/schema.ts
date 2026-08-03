import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const bookings = sqliteTable(
  "bookings",
  {
    id: text("id").primaryKey(),
    identityKey: text("identity_key").notNull(),
    source: text("source", { enum: ["email", "telegram"] }).notNull(),
    attendeeName: text("attendee_name").notNull(),
    attendeeEmail: text("attendee_email"),
    telegramUserId: text("telegram_user_id"),
    telegramChatId: text("telegram_chat_id"),
    classDate: text("class_date").notNull(),
    classType: text("class_type", { enum: ["beginner", "experienced"] }).notNull(),
    classTime: text("class_time").notNull(),
    timezone: text("timezone").notNull().default("Europe/Warsaw"),
    status: text("status", { enum: ["booked", "cancelled"] }).notNull().default("booked"),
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
    index("bookings_status_idx").on(table.status),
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
