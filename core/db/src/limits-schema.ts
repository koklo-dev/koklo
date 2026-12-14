import { bigint, integer, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
import { organizations } from "./auth-schema.ts";

/**
 * Rate limit counters (KO-026), one fixed window per key: `person:<id>`, `token:<id>`, `organization:<id>` for
 * operation calls, `auth:<route>:<address>` for sign-in, email code and invitation routes. Kept in PostgreSQL so every
 * API process shares them without Redis; the API reaches them only through its `RateLimitStore` port.
 */
export const coreRateLimits = pgTable("core_rate_limits", {
  key: text("key").primaryKey(),
  windowStartedAt: timestamp("window_started_at", { withTimezone: true }).notNull().defaultNow(),
  hits: integer("hits").notNull().default(0),
});

/**
 * AI spending of an organization per UTC month (KO-026), fed by every recorded AI call (tokens and metered cost,
 * KO-017). The monthly budget is checked against it before each provider call.
 */
export const coreAiUsage = pgTable(
  "core_ai_usage",
  {
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    /** `2026-12`: the UTC month. */
    month: text("month").notNull(),
    calls: integer("calls").notNull().default(0),
    inputTokens: bigint("input_tokens", { mode: "number" }).notNull().default(0),
    outputTokens: bigint("output_tokens", { mode: "number" }).notNull().default(0),
    costMicroUsd: bigint("cost_micro_usd", { mode: "number" }).notNull().default(0),
    /** When the 80 % warning of the month went out, once. */
    capWarnedAt: timestamp("cap_warned_at", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.month] })],
);
