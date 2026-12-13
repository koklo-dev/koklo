# 0001 — The database is the source of truth for editing, GitHub is a synced copy

- **Status**: accepted on 2026-12-11 (Jo's decision), replaces ADR 0024 of koklo-legacy-2

## Context
In the legacy Koklo, the spec lived in files of the GitHub repository and the database only kept an index of it.
Every save waited for GitHub (30 to 45 s measured, up to a minute). The deferred write of ADR 0024 removed the wait for
the commit, but kept a queue in every click, a full re-index of the spec per batch, a single write at a time per
project and screens polling the server every 2 s.

## Decision
- Spec elements are rows (`spec_entities`), with one version per element. Every change goes through `writeEntity`:
  version check on that element only, log (`spec_changes`), `pg_notify`, in one transaction.
- A worker (pg-boss queue `project-sync`, `stately` policy, key = project) groups pending changes and writes ONE
  commit, without forcing the branch. A commit in progress is recorded before the call (`inflight`) so it can be
  recognised after a crash (`Koklo-Changes` trailer).
- A push made outside Koklo is imported: only files whose blob SHA changed are read; three-way merge, field by field,
  with what is waiting to be committed; the same field changed on both sides creates a conflict to resolve.
- A transient failure erases nothing: retry from 5 s to 5 min. A lasting failure blocks sync, not writing.
- Screens receive events over SSE (`GET /events`), replayable with `Last-Event-ID`.

## Consequences
- Writes measured at 3 ms median and 7 ms at the 95th percentile (200 writes, local Postgres).
- Git is no longer the source of truth at every instant, but keeps the full history and can still be edited by hand.
- Every new kind of element is added through a codec; spec files are produced from the rows.
