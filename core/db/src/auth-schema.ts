import {
  bigint,
  boolean,
  customType,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * Tables of Better Auth (users, sessions, linked accounts, verification tokens) and of its
 * `organization` plugin. The JS keys are Better Auth's field names: the Drizzle adapter reads them as is.
 */
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  /**
   * Language and region (ADR 0007, KO-022): BCP 47 (`fr-FR`), IANA time zone and an optional format region (`FR`).
   * Null until the person confirms them at onboarding (KO-110): detected values are never saved silently.
   */
  locale: text("locale"),
  formatRegion: text("format_region"),
  timeZone: text("time_zone"),
  /** The zone follows the browser (true) or stays the chosen one (false); true until she turns it off (KO-110). */
  timeZoneAutomatic: boolean("time_zone_automatic").notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    activeOrganizationId: text("active_organization_id"),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const accounts = pgTable(
  "accounts",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("accounts_user_idx").on(t.userId)],
);

export const verifications = pgTable(
  "verifications",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("verifications_identifier_idx").on(t.identifier)],
);

export const organizations = pgTable("organizations", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  logo: text("logo"),
  /** The colour of its mark (`#rrggbb`, taken from the logo); null: the theme's ink (KO-103). */
  logoColor: text("logo_color"),
  createdAt: createdAt(),
  metadata: text("metadata"),
  /** Defaults for its people who have not chosen (ADR 0007), copied from its creator's confirmed values. */
  defaultLocale: text("default_locale"),
  defaultTimeZone: text("default_time_zone"),
});

export const members = pgTable(
  "members",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    createdAt: createdAt(),
    /** When the person last picked this organization to work in (KO-102); null until she has. */
    lastOpenedAt: timestamp("last_opened_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("members_org_user_idx").on(t.organizationId, t.userId)],
);

export const invitations = pgTable(
  "invitations",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: text("role"),
    status: text("status").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
    inviterId: text("inviter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (t) => [index("invitations_org_idx").on(t.organizationId)],
);

/** The tables under Better Auth's model names, for the Drizzle adapter. */
export const authSchema = {
  user: users,
  session: sessions,
  account: accounts,
  verification: verifications,
  organization: organizations,
  member: members,
  invitation: invitations,
};

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea",
});

/**
 * Installation of the GitHub App attached to a Koklo organization. The link is proven on the return from GitHub: the
 * person who installs must see the installation with their own token (otherwise anyone could claim
 * someone else's installation).
 */
export const githubInstallations = pgTable(
  "github_installations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    installationId: bigint("installation_id", { mode: "number" }).notNull(),
    accountLogin: text("account_login").notNull(),
    accountType: text("account_type", { enum: ["Organization", "User"] }).notNull(),
    installedBy: text("installed_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    suspendedAt: timestamp("suspended_at", { withTimezone: true }),
    /**
     * When GitHub refused the installation's access (expired or revoked): the worker sets it, the bell tells the
     * organization's Owners and Admins, and installing the app again clears it (KO-105).
     */
    tokenExpiredAt: timestamp("token_expired_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("github_installations_org_inst_idx").on(t.organizationId, t.installationId)],
);

/**
 * API key of an AI provider (one per provider and per organization), encrypted with AES-256-GCM with the
 * `KOKLO_ENCRYPTION_KEY` key ring; associated data `llmCredentialAad(organization, provider)`. The plaintext is
 * never read back by the API, only by the call to the provider.
 */
export const llmCredentials = pgTable(
  "llm_credentials",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    ciphertext: bytea("ciphertext").notNull(),
    nonce: bytea("nonce").notNull(),
    keyVersion: integer("key_version").notNull(),
    /** Last four characters, to recognize the key on screen. */
    hint: text("hint").notNull(),
    defaultModel: text("default_model"),
    baseUrl: text("base_url"),
    invalidatedAt: timestamp("invalidated_at", { withTimezone: true }),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("llm_credentials_org_provider_idx").on(t.organizationId, t.provider)],
);
