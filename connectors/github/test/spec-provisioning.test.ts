import {
  type GitProvider,
  GitProviderUnavailableError,
  type RepoRef,
  SCOPING_BRANCH,
} from "@koklo/domain";
import { describe, expect, it } from "vitest";
import {
  buildInitialSpecFiles,
  InvalidRepoNameError,
  isValidRepoName,
  ProvisionError,
  projectSlugOf,
  provisionSpecRepo,
  specRepoName,
} from "../src/index.ts";
import { InMemoryGitProvider } from "../src/testing/index.ts";

/**
 * TK-93 batch A (B302): provisioning of the spec repository and naming rules, extracted from the API
 * to be shared with the worker. Behaviour unchanged; failures throw `ProvisionError`.
 */
const ORG = { kind: "organization", login: "acme" } as const;
const REF: RepoRef = { owner: ORG, name: "portail-spec" };

const make = () => {
  let ids = 0;
  return new InMemoryGitProvider({
    now: () => new Date("2026-11-09T10:00:00.000Z"),
    nextId: () => String(++ids),
  });
};
const files = () =>
  buildInitialSpecFiles({
    projectName: "Portail",
    organizationSlug: "acme",
    projectSlug: "portail",
  });
/** The only three provisioning operations, delegated to the fake; `over` replaces some of them. */
const wrap = (
  provider: InMemoryGitProvider,
  over: Partial<Pick<GitProvider, "createRepo" | "writeCommit" | "createBranch">>,
): GitProvider =>
  ({
    createRepo: (request) => provider.createRepo(request),
    writeCommit: (request) => provider.writeCommit(request),
    createBranch: (request) => provider.createBranch(request),
    ...over,
  }) as GitProvider;
const authOf = async (provider: GitProvider) => {
  const auth = await provider.authenticate({ installation: { id: "1", owner: ORG } });
  return { create: auth, write: auth };
};

describe("the skeleton's texts follow the project's content language (ADR 0007)", () => {
  const textsIn = (contentLocale?: "fr" | "en") =>
    buildInitialSpecFiles({
      projectName: "Portail",
      organizationSlug: "acme",
      projectSlug: "portail",
      ...(contentLocale ? { contentLocale } : {}),
    });
  const read = (files: ReturnType<typeof textsIn>, path: string) =>
    files.find((file) => file.path === path)?.content ?? "";

  it("writes French for fr and by default, English for en, with the same files", () => {
    const fr = textsIn("fr");
    const en = textsIn("en");
    expect(read(fr, "README.md")).toContain("Dépôt de spécification géré par Koklo");
    expect(read(textsIn(), "README.md")).toBe(read(fr, "README.md"));
    expect(read(en, "README.md")).toContain("Specification repository managed by Koklo");
    expect(read(en, "architecture/overview/01-contexte.md")).toContain("Architecture: context");
    expect(read(en, "tech/cahier-technique/01-objet.md")).toContain("Technical file");
    expect(en.map((file) => file.path)).toEqual(fr.map((file) => file.path));
    expect(read(en, "koklo.project.yaml")).toBe(read(fr, "koklo.project.yaml"));
  });
});

describe("TK-106 initial structure in format v2", () => {
  it("manifest spec_version 2, sections 01-*, design/rules.yaml, quality/scenarios, no relations.yaml", () => {
    const written = files();
    const paths = written.map((file) => file.path);
    expect(written.find((file) => file.path === "koklo.project.yaml")?.content).toContain(
      "spec_version: 2\n",
    );
    for (const expected of [
      "architecture/overview/01-contexte.md",
      "tech/cahier-technique/01-objet.md",
      "design/rules.yaml",
      "quality/scenarios/.gitkeep",
    ]) {
      expect(paths).toContain(expected);
    }
    for (const gone of ["data/relations.yaml", ".koklo/rules.yaml", "tests/scenarios/.gitkeep"]) {
      expect(paths).not.toContain(gone);
    }
  });
});

describe("TK-111 architecture folders", () => {
  it("components, flows and decisions: empty folders kept by a .gitkeep, no example entity", () => {
    const paths = files().map((file) => file.path);
    for (const directory of ["architecture/components", "architecture/flows", "architecture/adr"]) {
      expect(paths, directory).toContain(`${directory}/.gitkeep`);
    }
    const entities = paths.filter((path) =>
      /^architecture\/(components|flows|adr)\/(?!\.gitkeep$)/.test(path),
    );
    expect(entities).toEqual([]);
    expect(paths).toContain("architecture/overview/01-contexte.md");
  });
});

describe("TK-117 threats folder", () => {
  it("empty security/threats kept by a .gitkeep, no example entity or scenario", () => {
    const paths = files().map((file) => file.path);
    expect(paths).toContain("security/threats/.gitkeep");
    expect(paths.filter((path) => path.startsWith("security/"))).toEqual([
      "security/threats/.gitkeep",
    ]);
    expect(paths.some((path) => path.endsWith(".feature"))).toBe(false);
  });
});

describe("TK-115 technical choices folder", () => {
  it("empty tech/stack kept by a .gitkeep; section 01 of the specification is unchanged", () => {
    const written = files();
    const paths = written.map((file) => file.path);
    expect(paths).toContain("tech/stack/.gitkeep");
    expect(paths.filter((path) => /^tech\/stack\/(?!\.gitkeep$)/.test(path))).toEqual([]);
    expect(paths).not.toContain("tech/environments.yaml");
    expect(written.find((file) => file.path === "tech/cahier-technique/01-objet.md")?.content).toBe(
      "# Cahier technique : objet\n\nÀ compléter pendant le cadrage : pile retenue, contraintes, environnements.\n",
    );
  });
});

describe("TK-93 repository names", () => {
  it("by default: <project slug>-spec; the slug is bounded to leave room for the suffix", () => {
    expect(specRepoName("Refonte du Portail", undefined)).toBe("refonte-du-portail-spec");
    expect(projectSlugOf("---")).toBe("projet");
    expect(specRepoName("x".repeat(300), undefined).length).toBeLessThanOrEqual(100);
  });

  it("requested name: accepted if it is valid for GitHub, otherwise InvalidRepoNameError", () => {
    expect(specRepoName("P", "mon_depot.v2")).toBe("mon_depot.v2");
    for (const bad of [".", "..", "a.git", "a b", "é", "", "x".repeat(101)]) {
      expect(isValidRepoName(bad), bad).toBe(false);
      expect(() => specRepoName("P", bad), bad).toThrow(InvalidRepoNameError);
    }
  });
});

describe("TK-93 provisionSpecRepo", () => {
  it("creates a private repository, a structure commit, then the cadrage branch", async () => {
    const provider = make();
    const created = await provisionSpecRepo(provider, await authOf(provider), {
      ref: REF,
      files: files(),
    });
    expect(created.ref).toEqual(REF);
    const { write } = await authOf(provider);
    const onBranch = await provider.readFile({
      auth: write,
      repo: REF,
      ref: SCOPING_BRANCH,
      path: "koklo.project.yaml",
    });
    expect(onBranch.content).toContain("portail");
  });

  it("a createRepo failure throws ProvisionError(createRepo) with the port error, without an orphan repository reported", async () => {
    const provider = make();
    const failure = new GitProviderUnavailableError({ operation: "createRepo" });
    const broken = wrap(provider, { createRepo: async () => Promise.reject(failure) });
    const orphans: string[] = [];
    const error = await provisionSpecRepo(
      broken,
      await authOf(provider),
      { ref: REF, files: files() },
      (_repo, step) => orphans.push(step),
    ).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ProvisionError);
    expect(error).toMatchObject({ step: "createRepo", cause: failure });
    expect(orphans).toEqual([]);
  });

  it("a failure after createRepo reports the orphan repository and names the step", async () => {
    const provider = make();
    const broken = wrap(provider, {
      writeCommit: async () =>
        Promise.reject(new GitProviderUnavailableError({ operation: "writeCommit" })),
    });
    const orphans: [string, string][] = [];
    const error = await provisionSpecRepo(
      broken,
      await authOf(provider),
      { ref: REF, files: files() },
      (repo, step) => orphans.push([repo.name, step]),
    ).catch((caught: unknown) => caught);
    expect(error).toMatchObject({ step: "writeCommit" });
    expect(orphans).toEqual([["portail-spec", "writeCommit"]]);
  });

  it("the ProvisionError message never quotes the port error's message", async () => {
    const secret = "ghs_SECRET_TOKEN_VALUE";
    const provider = make();
    const broken = wrap(provider, { createRepo: async () => Promise.reject(new Error(secret)) });
    const error = (await provisionSpecRepo(broken, await authOf(provider), {
      ref: REF,
      files: files(),
    }).catch((caught: unknown) => caught)) as Error;
    expect(error.message).not.toContain(secret);
  });
});

describe("the manifest's format follows the framing preview (KO-401)", () => {
  const input = { projectName: "Portail", organizationSlug: "lune", projectSlug: "portail" };
  const manifestOf = (versioned?: boolean) =>
    buildInitialSpecFiles({ ...input, ...(versioned === undefined ? {} : { versioned }) }).find(
      (file) => file.path === "koklo.project.yaml",
    )?.content;

  it("is v0.1.0's, byte for byte, without it", () => {
    const v010 =
      'projet: "portail"\norganisation: "lune"\nspec_version: 2\nextends: []\nrepos: []\n';
    expect(manifestOf()).toBe(v010);
    expect(manifestOf(false)).toBe(v010);
  });

  it("is format 3 with it, the rest unchanged", () => {
    expect(manifestOf(true)).toBe(manifestOf()?.replace("spec_version: 2", "spec_version: 3"));
  });
});
