---
doc_version: 0.1.0
status: accepted
last_reviewed: 2026-12-20
covers_commit: HEAD
---
# 0012 — Refuse AI keys pasted in a conversation

- **Status**: accepted provisionally on 2026-12-20, to be confirmed by Jo; **reversible** (see "How to reverse")
- **Date**: 2026-12-20
- **Deciders**: ticket KO-204 (cautious answer to the question left open in sprint 1, KO-206 context)

## Context
A person can paste a provider API key (Anthropic, OpenAI, Google…) into the conversation with Koklo, hoping the agent will "use it". Since the key is the organization's money and access, and a conversation is stored, framed into prompts and sent to a provider, the key would end up in clear text in messages, logs and a third party's systems. Keys have a safe place: Settings (KO-104), where they are encrypted and bound to the organization and the provider.

## Options considered
| Option | Pros | Cons |
|--------|------|------|
| A. Refuse, never store or use, point to Settings | No clear-text key in messages, prompts or logs; one rule to explain | The person must go to Settings; detection is by key shape and cannot be complete |
| B. Accept it and save it for the organization | Convenient | A secret travels through the chat and the model; a mistake saves the wrong key |
| C. Accept it for the one run only | No storage | Still reaches the model and the provider's logs |

## Decision
Option A. The agent core (`core/llm/src/agent/key-guard.ts`) checks the person's request, and every source and "already proposed" text, on a normalized text (NFKC, every `Default_Ignorable_Code_Point` removed). A labelled secret (`api_key: …`) counts only when its value looks random (24+ characters, digits and letters), so ordinary code and placeholders pass.

When a key is found **in the person's request**:
- no model is called; the key is never used;
- the message is stored **redacted** (`core_agent_messages.redacted = true`, content "[Message removed…]"), never as written;
- Koklo answers (`kit.agent.aiKeyRefused`, in the person's language) to add the key in Settings, and that the key should be replaced if it is theirs, since it is now in the chat.
When a key is found **in a source or an "already proposed" text** (content the person did not type), only that text is left out of the run, the rest goes on, and Koklo says so with its own message (`kit.agent.sourceKeyLeftOut`); the person's message is stored as written.
The guard only reports which provider the key looks like, never any part of the key.

## Where the guard runs
In `runProposal`, so in every proposal run (`runKokloTurn`). The agent loop (`createKokloAgent`, `ToolLoopAgent`) does **not** call it: it only builds the agent. The conversation turn (KO-206) calls it too: `koklo.openTurn` runs `guardAgainstPastedKey` on each message before the model is built, stores a refused one redacted, and answers in the person's language without any model run. `koklo.ask` (MCP) goes through the same turn. The streaming route (`POST /api/koklo/chat`) opens the turn through `koklo.openTurn`, so it cannot skip the guard. The guard also covers what the person did not type: a key in the open page's title or the project version (`context.page`, `context.version`) is left out of the stored context and of the context block, and a part of Koklo's answer that holds a key (a tool's input or output, or text) is stored removed and replayed removed, so a key read from a page never reaches the history or a later prompt.

## Consequences
- A pasted key is refused even when the person's intent is good.
- Detection is best effort (known prefixes and a labelled secret); a key without a recognizable shape is not caught. This is a guard against the common accident.
- The keys of Settings are untouched.

## How to reverse
This is a product choice, reversible without data migration: to accept pasted keys, replace the refusal in `runProposal` by a hand-off to the Settings operation (KO-104) with an explicit confirmation card, and remove the guard's call. Stored messages stay valid (the `redacted` flag only marks past refusals).
