import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import * as domain from "../src/index.ts";
import domainVitestConfig, { domainCoverageThresholds } from "../vitest.config.ts";

const root = resolve(import.meta.dirname, "..");
const srcDir = resolve(root, "src");
const FILES = [
  "errors.ts",
  "index.ts",
  "ticket-counters.ts",
  "ticket-key.ts",
  "ticket-package.ts",
  "ticket-sensitivity.ts",
  "ticket-status.ts",
  "ticket-transitions.ts",
  "ticket.ts",
];
const importsOf = (source: string) =>
  [...source.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].map((m) => m[1] as string);
const ALLOWED_EXTERNAL = new Set(["@koklo/contract", "@koklo/config"]);

describe("F1 purity of the imports of src", () => {
  it("holds the 9 expected files", () => {
    expect(readdirSync(srcDir).sort()).toEqual(expect.arrayContaining(FILES));
  });

  it("only imports relative files or @koklo/contract | @koklo/config (no Prisma, Nest, Octokit, fs, node:*)", () => {
    const files = readdirSync(srcDir).filter((f) => f.endsWith(".ts"));
    expect(files.length).toBeGreaterThan(0);
    for (const file of files) {
      for (const spec of importsOf(readFileSync(resolve(srcDir, file), "utf8"))) {
        const ok = spec.startsWith("./") || ALLOWED_EXTERNAL.has(spec);
        expect(ok, `${file} importe « ${spec} »`).toBe(true);
      }
    }
  });
});

describe("public API of untrusted data marking (TK-50a)", () => {
  it("exports the names of marking, framing and validation", () => {
    for (const name of [
      "UNTRUSTED_ORIGINS",
      "Untrusted",
      "revealUntrusted",
      "Trusted",
      "trusted",
      "revealTrusted",
      "UNTRUSTED_DATA_POLICY",
      "FramedPrompt",
      "framePrompt",
      "unvalidated",
      "validateLlmOutput",
      "LlmInvalidOutputError",
    ]) {
      expect(domain, name).toHaveProperty(name);
    }
  });

  it("exports nothing unexpected among the LLM port's names (closed list of values)", () => {
    const llmValues = Object.keys(domain)
      .filter((name) => /llm|Llm|LLM|Untrusted|Trusted|trusted|FramedPrompt|framePrompt/.test(name))
      .sort();
    expect(llmValues).toMatchSnapshot();
  });
});

describe("F2 package.json and tag", () => {
  const pkg = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8"));
  it("has no third-party runtime dependency", () => {
    const deps = Object.keys(pkg.dependencies ?? {});
    expect(deps.filter((d) => !ALLOWED_EXTERNAL.has(d))).toEqual([]);
  });
  it("carries the domain tag", () => {
    const turbo = JSON.parse(readFileSync(resolve(root, "turbo.json"), "utf8"));
    expect(turbo.tags).toEqual(["domain"]);
  });
});

describe("CA2.c coverage thresholds", () => {
  it("sets branches 90 and lines 80", () => {
    expect(domainCoverageThresholds).toEqual({ lines: 80, branches: 90 });
    const thresholds = (domainVitestConfig as { test?: { coverage?: { thresholds?: unknown } } })
      .test?.coverage?.thresholds;
    expect(thresholds).toMatchObject({ lines: 80, branches: 90 });
  });
});

describe("public API", () => {
  it("exports the contract's entry points", () => {
    for (const name of [
      "TICKET_STATUSES",
      "isTicketStatus",
      "canTransition",
      "transitionTicket",
      "formatTicketKey",
      "parseTicketKey",
      "nextTicketKey",
      "assertUniqueKeys",
      "TICKET_PACKAGES",
      "parseTicketPackage",
      "pkgFromLabels",
      "SENSITIVITIES",
      "requiresHumanApproval",
      "recordAttempt",
      "recordReviewRound",
      "escalate",
      "createTicket",
      "InvalidTicketTransitionError",
      "InvalidTicketStatusError",
      "InvalidTicketKeyError",
      "DuplicateTicketKeyError",
      "TicketPackageError",
      "InvalidSensitivityError",
      "CounterLimitReachedError",
      "InvalidTicketError",
    ]) {
      expect(domain, name).toHaveProperty(name);
    }
  });
});
