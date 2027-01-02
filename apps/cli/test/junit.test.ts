import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { describe, expect, it, vi } from "vitest";
import { parseJunit, readJunit, sendRun, sendTicketTests } from "../src/junit.ts";

const PROJECT = "0b6f2d1e-8f43-4c3e-9d65-2d7a1c4b5e6f";
const answer = (value: unknown): CallToolResult => ({
  content: [{ type: "text", text: JSON.stringify(value) }],
});

const REPORT = `<?xml version="1.0" encoding="UTF-8"?>
<!-- <testcase name="commented out"/> -->
<testsuites>
  <testsuite name="deposit" tests="5">
    <testcase classname="deposit.spec.ts" name="pays 10 € @TS-016-1" time="0.2"/>
    <testcase classname="deposit.spec.ts" name="sends the receipt &amp; the &#233;mail">
      <properties>
        <property name="tag" value="@ts-016-2"/>
        <property name="@TS-016" value=""/>
        <property name="owner" value="awa"/>
      </properties>
    </testcase>
    <testcase classname="deposit.spec.ts" name='refuses the card @TS-016-3'>
      <failure message="expected refusal"><![CDATA[<testcase name="inside"/>]]></failure>
    </testcase>
    <testcase name="crashes"><error message="boom"/></testcase>
    <testcase name="later"><skipped/></testcase>
    <testcase name=""/>
  </testsuite>
</testsuites>`;

describe("reading a JUnit report (KO-1003, KO-1288)", () => {
  it("gives each test case its name, outcome and property tags", () => {
    expect(parseJunit(REPORT)).toEqual([
      { name: "deposit.spec.ts › pays 10 € @TS-016-1", outcome: "passed" },
      {
        name: "deposit.spec.ts › sends the receipt & the émail",
        outcome: "passed",
        tags: ["@TS-016-2", "@TS-016"],
      },
      { name: "deposit.spec.ts › refuses the card @TS-016-3", outcome: "failed" },
      { name: "crashes", outcome: "failed" },
      { name: "later", outcome: "skipped" },
    ]);
  });

  it("keeps the name alone when it already holds its class name, and reads hexadecimal entities", () => {
    expect(parseJunit(`<testcase classname="a.b" name="a.b &#x2014; works &unknown;"/>`)).toEqual([
      { name: "a.b — works &unknown;", outcome: "passed" },
    ]);
  });

  it("refuses a file it cannot read, or one with no test case", () => {
    const dir = mkdtempSync(join(tmpdir(), "koklo-junit-"));
    writeFileSync(join(dir, "empty.xml"), "<testsuites/>");
    writeFileSync(join(dir, "report.xml"), REPORT);
    expect(() => readJunit("missing.xml", dir)).toThrow(
      "Cannot read the JUnit report missing.xml.",
    );
    expect(() => readJunit("empty.xml", dir)).toThrow("empty.xml holds no test case.");
    expect(readJunit("report.xml", dir)).toHaveLength(5);
  });
});

describe("koklo acceptance report (KO-1003)", () => {
  const tests = parseJunit(REPORT);

  it("sends the run for the commit deployed and says where the scenarios stand", async () => {
    const callTool = vi.fn(async () =>
      answer({
        campaign: "R-1",
        commit: "a3f9c21e5b7d",
        taken: true,
        scenarios: { passed: 82, failed: 1, toPlay: 1 },
        returnsOpened: 1,
      }),
    );
    const out = await sendRun({ callTool }, PROJECT, tests, {
      sha: "a3f9c21e5b7d",
      repository: "atelier-lumiere/portail",
    });
    expect(callTool).toHaveBeenCalledWith({
      name: "acceptance_reportRun",
      arguments: {
        projectId: PROJECT,
        repository: "atelier-lumiere/portail",
        commit: "a3f9c21e5b7d",
        tests,
      },
    });
    expect(out.failed).toBe(1);
    expect(out.text).toContain("Reported 2 of 5 tests passed on a3f9c21 for campaign R-1.");
    expect(out.text).toContain("Scenarios: 82 passed, 1 failed, 1 left to the team.");
    expect(out.text).toContain("1 return(s) to classify opened");
  });

  it("says the campaign stays on its commit once its report was sent, and fails nothing", async () => {
    const callTool = vi.fn(async () =>
      answer({
        campaign: "R-1",
        commit: "c0ffee1",
        taken: false,
        scenarios: { passed: 0, failed: 3, toPlay: 0 },
        returnsOpened: 0,
      }),
    );
    const out = await sendRun({ callTool }, PROJECT, tests, { sha: "c0ffee1", repository: "a/b" });
    expect(out.failed).toBe(0);
    expect(out.text).toContain("the campaign stays on its commit");
  });

  it("gives Koklo's refusal in its words", async () => {
    const callTool = vi.fn(async () => ({
      isError: true,
      content: [{ type: "text" as const, text: "No acceptance campaign is open for v0.1.0." }],
    }));
    await expect(
      sendRun({ callTool }, PROJECT, tests, { sha: "c0ffee1", repository: "a/b" }),
    ).rejects.toThrow("No acceptance campaign is open for v0.1.0.");
  });
});

describe("koklo tickets report (KO-1288)", () => {
  const tests = parseJunit(REPORT);

  it("sends the tests to the ticket's pull request with its full head commit only", async () => {
    const callTool = vi.fn(async () => answer({ key: "TK-110" }));
    const sha = "a".repeat(40);
    const out = await sendTicketTests({ callTool }, PROJECT, tests, {
      ticket: "TK-110",
      headSha: sha,
    });
    expect(callTool).toHaveBeenCalledWith({
      name: "tickets_reportTests",
      arguments: { projectId: PROJECT, ticket: "TK-110", tests, headSha: sha },
    });
    expect(out).toEqual({ text: "Reported 2 of 5 tests passed for TK-110.\n", failed: 2 });
    await sendTicketTests({ callTool }, PROJECT, tests, { ticket: "TK-110", headSha: "a3f9c21" });
    expect(callTool).toHaveBeenLastCalledWith({
      name: "tickets_reportTests",
      arguments: { projectId: PROJECT, ticket: "TK-110", tests },
    });
  });
});
