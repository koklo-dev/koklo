import type { projects } from "@koklo/db";
import { createTranslator, kitMessages } from "@koklo/kit";
import { type CheckRunJob, PermanentGitError, TransientGitError } from "@koklo/sync";
import { MemoryGit } from "@koklo/sync/testing";
import { describe, expect, it } from "vitest";
import { runCheckRun } from "../src/check-run.ts";

/** KO-1011: the generic `check-run` job, against the in-memory git port. */
const SHA = `a3f9c21${"0".repeat(33)}`;
const catalog = {
  "demo.check.title": (_inputs: unknown, options?: { locale?: string }) =>
    options?.locale === "fr" ? "Koklo · recette signée" : "Koklo · acceptance signed",
  "demo.check.summary": (inputs: { date?: string }, options?: { locale?: string }) =>
    options?.locale === "fr" ? `Signé le ${inputs.date}` : `Signed on ${inputs.date}`,
};
const translator = createTranslator([kitMessages, catalog as never]);

const project = (contentLocale = "fr") =>
  ({ id: "p1", contentLocale }) as unknown as typeof projects.$inferSelect;

const job = (overrides: Partial<CheckRunJob> = {}): CheckRunJob => ({
  projectId: "p1",
  repository: "atelier/portail",
  sha: SHA,
  name: "koklo/version",
  state: "success",
  title: { key: "demo.check.title" },
  summary: { key: "demo.check.summary", params: { date: "2027-03-03T22:30:00.000Z" } },
  dates: ["date"],
  ...overrides,
});

describe("the check-run job (KO-1011)", () => {
  it("publishes the run in the project's content language, its day in UTC", async () => {
    const git = new MemoryGit();
    const outcome = await runCheckRun(
      { projectOf: async () => project(), gitFor: async () => git, translator },
      job(),
    );
    expect(outcome).toEqual({ kind: "published" });
    expect(git.checks).toEqual([
      {
        repository: "atelier/portail",
        sha: SHA,
        name: "koklo/version",
        status: "completed",
        conclusion: "success",
        title: "Koklo · recette signée",
        summary: "Signé le 3 mars",
      },
    ]);
  });

  it("publishes a running check without a conclusion, in English for an English project", async () => {
    const git = new MemoryGit();
    await runCheckRun(
      { projectOf: async () => project("en-GB"), gitFor: async () => git, translator },
      job({ state: "in_progress", dates: [] }),
    );
    expect(git.checks[0]).toEqual(
      expect.objectContaining({ status: "in_progress", title: "Koklo · acceptance signed" }),
    );
    expect(git.checks[0]).not.toHaveProperty("conclusion");
  });

  it("skips a short commit, a project gone and a lasting refusal", async () => {
    const git = new MemoryGit();
    const deps = { projectOf: async () => project(), gitFor: async () => git, translator };
    expect(await runCheckRun(deps, job({ sha: "a3f9c21" }))).toEqual({ kind: "skipped" });
    expect(await runCheckRun({ ...deps, projectOf: async () => undefined }, job())).toEqual({
      kind: "skipped",
    });
    git.failures.push({ op: "publishCheck", error: new PermanentGitError("no installation") });
    expect(await runCheckRun(deps, job())).toEqual({ kind: "skipped" });
    const refused = await runCheckRun(
      {
        ...deps,
        gitFor: async () => {
          throw new PermanentGitError("not linked");
        },
      },
      job(),
    );
    expect(refused).toEqual({ kind: "skipped" });
    expect(git.checks).toEqual([]);
  });

  it("throws while GitHub does not answer, so that pg-boss tries again", async () => {
    const git = new MemoryGit();
    git.failures.push({ op: "publishCheck", error: new TransientGitError("503") });
    await expect(
      runCheckRun({ projectOf: async () => project(), gitFor: async () => git, translator }, job()),
    ).rejects.toThrow("503");
    await runCheckRun(
      { projectOf: async () => project(), gitFor: async () => git, translator },
      job(),
    );
    expect(git.checks).toHaveLength(1);
  });
});
