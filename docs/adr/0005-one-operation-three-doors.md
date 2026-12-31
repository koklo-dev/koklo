# 0005 — One operation, three doors: the screen, MCP and the Koklo agent

- **Status**: accepted on 2026-12-13 (Jo's decision)
- **Builds on**: [0011](0011-llm-port-and-untrusted-data.md) (untrusted data in prompts)

## Context
Jo's rule (2026-12-12): anything Koklo's server agent does, a local agent connected over MCP (Claude Code, Codex,
Cursor) can do too, within its person's permissions, and without opening Koklo. Maintained by hand, this parity is
lost with the first route added in a hurry.

## Decision
- Every Koklo action is a Kit **operation**: an id `module.verb`, a sentence that describes it, a permission, an
  input and an output (zod), an effect (`read`, `write`, `irreversible`) and a `run` function that does not know
  which door called it.
- The platform exposes each operation through three doors, generated from the same registry:
  1. **the screen**: typed oRPC route (`/rpc/<module>/<operation>`), generated typed client;
  2. **MCP**: tool `module_verb` on `/mcp` (streamable HTTP) and locally through `koklo mcp` (stdio);
  3. **the Koklo agent**: AI SDK tool given to the server agent.
- All three doors check the same permission, for the same person. An agent token carries its person's permissions,
  never more. A community app gets the permissions accepted at install time, taken from the same list.
- An `irreversible` operation (sign a version, sign an acceptance report, go to production) requires a confirmation
  made by a person in Koklo, whatever the door. No agent merges a pull request.
- Every write operation leaves a log entry with the door used ("Léa, through her agent").
- A parity test in CI checks that operations, routes, MCP tools and agent tools form the same set.

## Consequences
- MCP parity is guaranteed by construction and by a test, not by review.
- The MCP server works with no window open: a whole project can be driven from a local agent.
- Hand-written routes (`apps/api/src/router.ts`) disappear in favour of the registry.
- The Koklo agent has no hidden power: what it lacks, local agents lack too, and vice versa.
- One exception, decided in KO-208: a module's `<module>.propose` (`defineProposal`) runs a model. The screen and MCP serve it; the Koklo agent does not get it as a tool (the invoker refuses it on the `agent` door), because the agent is a model already and the tool would nest one run in another. The parity test lists the exclusion (`agentExcluded`) and fails for any other operation missing a door.
- A second way, decided in KO-702: an action that writes what a model proposed (`design.proposeSystem`) is marked `asksKoklo` and keeps its three doors. On the screen and MCP the invoker hands it the agent, whose `draft()` makes the one model call (`askKoklo` in core/kit). On the `agent` door it gets `NESTED_AGENT`, which refuses with `kit.error.agentNested`: Koklo, already a model, writes the content itself and passes it in the input. No run is nested and the parity test needs no exclusion.
