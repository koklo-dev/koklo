/** One rate limit: at most `limit` calls per window of `windowSeconds`; a `limit` of 0 turns it off. */
export interface RateLimitRule {
  readonly limit: number;
  readonly windowSeconds: number;
}

/**
 * The instance's limits (KO-026), from environment variables. The defaults suit a small self-hosted instance: a person
 * clicking fast never meets them, a looping agent does.
 */
export interface Limits {
  /** Operation calls of a person, on the screen and through the Koklo agent. */
  readonly person: RateLimitRule;
  /** Operation calls of one agent token over MCP: lower than a person's, so a looping agent stops first. */
  readonly agentToken: RateLimitRule;
  /** Every operation call of an organization, all doors together. */
  readonly organization: RateLimitRule;
  /** Sign-in, email code and invitation routes, per client address and route. */
  readonly auth: RateLimitRule;
  /** The page of an invitation's link and its "ask for a new one" button (KO-303), per client address. */
  readonly invitationPage: RateLimitRule;
  /** Sign-in emails one email address may ask for, whoever asks (on top of `auth`); 0 turns it off. */
  readonly authEmailAddress: RateLimitRule;
  /** Invitation emails (new and resent) one organization may send per day; 0 turns it off. */
  readonly invitationsPerOrganization: RateLimitRule;
  /** AI key checks (each one calls a provider for up to 15 s) per organization; 0 turns it off. */
  readonly aiKeyChecks: RateLimitRule;
  /** AI key checks of one organization running at the same time on this process; 0 turns it off. */
  readonly aiKeyChecksConcurrent: number;
  /** Koklo's proposal runs of the Functional spec (KO-405) launched per project per hour; 0 turns it off. */
  readonly functionalRuns: RateLimitRule;
  /** Proposal runs of one organization going on at the same time; 0 turns it off. */
  readonly functionalRunsActive: number;
  /**
   * Messages a client of the agency may write to Koklo (KO-308), per person: a short burst and a day. The agency's key
   * pays for them, so a client has her own small share; the team's conversations are not counted here.
   */
  readonly clientMessages: RateLimitRule;
  readonly clientMessagesDaily: RateLimitRule;
  /** AI budget per organization and UTC month, in micro-dollars; undefined: no ceiling. */
  readonly aiMonthlyBudgetMicroUsd: number | undefined;
}

const MINUTE = 60;
const FIFTEEN_MINUTES = 15 * MINUTE;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function countOf(env: NodeJS.ProcessEnv, name: string, fallback: number): number {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new Error(`Invalid configuration (${name}: a whole number, 0 to turn the limit off)`);
  }
  return value;
}

function budgetOf(env: NodeJS.ProcessEnv): number | undefined {
  const raw = env.KOKLO_AI_MONTHLY_BUDGET_USD?.trim();
  if (!raw) return undefined;
  const usd = Number(raw);
  if (!Number.isFinite(usd) || usd < 0) {
    throw new Error("Invalid configuration (KOKLO_AI_MONTHLY_BUDGET_USD: an amount in US dollars)");
  }
  return Math.round(usd * 1_000_000);
}

export function readLimits(env: NodeJS.ProcessEnv = process.env): Limits {
  const perMinute = (name: string, fallback: number): RateLimitRule => ({
    limit: countOf(env, name, fallback),
    windowSeconds: MINUTE,
  });
  return {
    person: perMinute("KOKLO_RATE_LIMIT_PERSON_PER_MINUTE", 300),
    agentToken: perMinute("KOKLO_RATE_LIMIT_AGENT_TOKEN_PER_MINUTE", 120),
    organization: perMinute("KOKLO_RATE_LIMIT_ORGANIZATION_PER_MINUTE", 1200),
    auth: {
      limit: countOf(env, "KOKLO_RATE_LIMIT_AUTH_PER_15_MINUTES", 20),
      windowSeconds: FIFTEEN_MINUTES,
    },
    invitationPage: {
      limit: countOf(env, "KOKLO_RATE_LIMIT_INVITATION_PAGE_PER_15_MINUTES", 60),
      windowSeconds: FIFTEEN_MINUTES,
    },
    authEmailAddress: {
      limit: countOf(env, "KOKLO_RATE_LIMIT_AUTH_EMAIL_PER_HOUR", 5),
      windowSeconds: HOUR,
    },
    invitationsPerOrganization: {
      limit: countOf(env, "KOKLO_RATE_LIMIT_INVITATIONS_PER_DAY", 100),
      windowSeconds: DAY,
    },
    clientMessages: {
      limit: countOf(env, "KOKLO_RATE_LIMIT_CLIENT_MESSAGES_PER_10_MINUTES", 10),
      windowSeconds: 10 * MINUTE,
    },
    clientMessagesDaily: {
      limit: countOf(env, "KOKLO_RATE_LIMIT_CLIENT_MESSAGES_PER_DAY", 40),
      windowSeconds: DAY,
    },
    aiKeyChecks: perMinute("KOKLO_RATE_LIMIT_AI_KEY_CHECKS_PER_MINUTE", 10),
    aiKeyChecksConcurrent: countOf(env, "KOKLO_AI_KEY_CHECKS_CONCURRENT", 2),
    functionalRuns: {
      limit: countOf(env, "KOKLO_RATE_LIMIT_FUNCTIONAL_RUNS_PER_HOUR", 10),
      windowSeconds: HOUR,
    },
    functionalRunsActive: countOf(env, "KOKLO_FUNCTIONAL_RUNS_ACTIVE", 3),
    aiMonthlyBudgetMicroUsd: budgetOf(env),
  };
}
