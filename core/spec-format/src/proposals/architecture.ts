import { z } from "zod";
import { COMPONENT_TYPES } from "../entities/architecture.ts";
import { PATTERNS } from "../entities/ids.ts";
import { safeText } from "./ai-text-policy.ts";

/**
 * Types `component`, `archflow`, `adr`, `doc_section` of the Architecture deliverable (TK-111): the field names follow those
 * of the operations `component.*`, `archflow.*`, `adr.*`, `doc.section.*` (English). The identifiers `C-<slug>` and
 * `ADR-<nnn>` are never given: the server sets them. An invalid payload is dropped by the worker's triage.
 */
const oneLine = (max: number) => safeText({ min: 1, max });
const link = (pattern: RegExp) => z.string().regex(pattern);
const participant = z
  .string()
  .regex(new RegExp(`${PATTERNS.component.source}|${PATTERNS.role.source}`));
const adrLink = z
  .string()
  .regex(
    new RegExp(
      [PATTERNS.feature, PATTERNS.table, PATTERNS.component, PATTERNS.rule, PATTERNS.flow]
        .map((pattern) => pattern.source)
        .join("|"),
    ),
  );

/** Links of a component (B615): 200 at most, like the `component.create|update` operations. */
const LINKS_MAX = 200;

/** Proposed dependency of a component (TK-114c, B635): shared by `dependsOn` and the links of the coverage pass. */
export const componentDependencySchema = z
  .object({
    to: link(PATTERNS.component),
    via: oneLine(120),
    async: z.boolean().optional(),
  })
  .strict();

/**
 * `specId` (TK-114b, B615): set by the code alone, when the proposal completes the links of a component already in the index;
 * the schema sent to the model omits it and the worker's sort drops any output that carries one.
 */
export const componentProposalSchema = z
  .object({
    specId: link(PATTERNS.component).optional(),
    name: oneLine(120),
    type: z.enum(COMPONENT_TYPES),
    zone: oneLine(120),
    responsibility: oneLine(500),
    owns: z.array(link(PATTERNS.table)).max(LINKS_MAX).optional(),
    serves: z.array(link(PATTERNS.feature)).max(LINKS_MAX).optional(),
    /** Roles that come in through this component (TK-114d, B650): `app` only, the worker's sort removes the rest. */
    actors: z.array(link(PATTERNS.role)).max(20).optional(),
    dependsOn: z.array(componentDependencySchema).max(30).optional(),
    decisions: z.array(link(PATTERNS.adr)).max(20).optional(),
    clientSummary: z.array(oneLine(200)).max(12).optional(),
  })
  .strict();

const message = z
  .object({
    from: participant,
    to: participant,
    text: oneLine(300),
    reply: oneLine(300).optional(),
    error: oneLine(300).optional(),
  })
  .strict();
const altBlock = z
  .object({
    block: z.literal("alt"),
    label: oneLine(200),
    messages: z.array(message).min(1).max(20),
  })
  .strict();
const separator = z.object({ block: z.literal("separator"), label: oneLine(200) }).strict();

/**
 * `specId` (TK-114d, B655): set by the code alone on a taken-over flow (identifier of the indexed flow it replaces); the schema
 * sent to the model omits it and the worker's sort drops any output that carries one.
 */
export const archflowProposalSchema = z
  .object({
    specId: link(PATTERNS.flow).optional(),
    flow: link(PATTERNS.flow),
    participants: z.array(participant).min(2).max(12),
    messages: z
      .array(z.union([message, altBlock, separator]))
      .min(1)
      .max(60),
    features: z.array(link(PATTERNS.feature)).max(20).optional(),
    rules: z.array(link(PATTERNS.rule)).max(20).optional(),
    decisions: z.array(link(PATTERNS.adr)).max(20).optional(),
  })
  .strict();

export const adrProposalSchema = z
  .object({
    title: oneLine(200),
    context: safeText({ min: 1, max: 2000, multiline: true }),
    decision: safeText({ min: 1, max: 2000, multiline: true }),
    positives: z.array(oneLine(300)).max(10).optional(),
    accepted: z.array(oneLine(300)).max(10).optional(),
    alternatives: z
      .array(z.object({ name: oneLine(120), reason: oneLine(300) }).strict())
      .min(1)
      .max(6),
    plain: safeText({ min: 1, max: 1000, multiline: true }).optional(),
    links: z.array(adrLink).max(30).optional(),
  })
  .strict();

/** `specId`: set by the code alone when the draft fills an existing empty section (TK-115, B723). */
export const docSectionProposalSchema = z
  .object({
    specId: link(/^DOC-[a-z0-9][a-z0-9-]*$/).optional(),
    title: oneLine(200),
    markdown: safeText({ min: 1, max: 8000, multiline: true }),
  })
  .strict();
