---
doc_version: 0.1.0
status: accepted
last_reviewed: 2026-12-20
covers_commit: HEAD
---
# 0012 — Refuse AI keys pasted in a conversation

- **Status**: accepted, **reversible** (see "How to reverse")
- **Date**: 2026-12-20
- **Deciders**: ticket KO-204 (cautious answer to the question left open in sprint 1, KO-206 context); to be confirmed by Jo

## Context
A person can paste a provider API key (Anthropic, OpenAI, Google…) into the conversation with Koklo, hoping the agent will "use it". Since the key is the organization's money and access, and a conversation is stored, framed into prompts and sent to a provider, the key would end up in clear text in messages, logs and a third party's systems. Keys have a safe place: Settings (KO-104), where they are encrypted and bound to the organization and the provider.

## Options considered
| Option | Pros | Cons |
|--------|------|------|
| A. Refuse, never store or use, point to Settings | No clear-text key in messages, prompts or logs; one rule to explain | The person must go to Settings; detection is by key shape and cannot be complete |
| B. Accept it and save it for the organization | Convenient | A secret travels through the chat and the model; a mistake saves the wrong key |
| C. Accept it for the one run only | No storage | Still reaches the model and the provider's logs |

## Decision
Option A. The agent core (`core/llm/src/agent/key-guard.ts`) checks the person's request and every source and "already proposed" text before anything else, on a normalized text (NFKC, invisible characters removed). When a provider key shape is found:
- no model is called; the key is never used;
- the message is stored **redacted** (`core_agent_messages.redacted = true`, content "[Message removed…]"), never as written;
- Koklo answers (`kit.agent.aiKeyRefused`, in the person's language) to add the key in Settings, and that the key should be replaced if it is theirs, since it is now in the chat.
The guard only reports which provider the key looks like, never any part of the key.

## Consequences
- A pasted key is refused even when the person's intent is good.
- Detection is best effort (known prefixes and a labelled secret); a key without a recognizable shape is not caught. This is a guard against the common accident.
- The keys of Settings are untouched.

## How to reverse
This is a product choice, reversible without data migration: to accept pasted keys, replace the refusal in `runProposal` by a hand-off to the Settings operation (KO-104) with an explicit confirmation card, and remove the guard's call. Stored messages stay valid (the `redacted` flag only marks past refusals).
