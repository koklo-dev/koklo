---
doc_version: 0.1.0
status: accepted
last_reviewed: 2026-11-01
covers_commit: bb9f740
---
# 0011 — LLM port and untrusted data

- **Status**: accepted (ticket TK-50 complete: batch 50a marking, framing and validation; 50b `LlmProvider` port, budget, opaque key, typed errors; 50c `FakeLlm` fake, conformance suite and `@koklo/domain/testing` export, all in `packages/domain`; the status takes effect when batch 50c is merged; the adapters come with TK-54)
- **Date**: 2026-11-01
- **Deciders**: tech lead, developer (ticket TK-50, batches 50a, 50b and 50c)

## Context
The product will soon send a language model content that does not come from Koklo: spec files, client suggestions, comments, issues, pull requests, Git content, inputs, briefs and outputs of other models. This content can carry a hidden instruction (prompt injection): "ignore everything", fake `system:` role, chat tags, tool call, fake end of data, bidirectional text. The acceptance criterion of TK-50 requires that content holding an instruction stays encapsulated as data. The vision (§6.3) forbids a model output from becoming a ticket without human validation. The domain stays pure (no I/O, no clock, no randomness, no dependency).

## Options considered
| Option | Pros | Cons |
|--------|------|------|
| A. Nominal types in the domain: `Untrusted` / `Trusted` / `FramedPrompt` / `Unvalidated` / `Validated`, framing with nonce blocks | The compiler forbids mixing data and instructions; no I/O; testable without network | Framing reduces the risk without removing it |
| B. Raw strings, escaping by the caller | No new API | Silent omissions, no compile-time guarantee |
| C. Lexical filtering of suspicious instructions | Easy to explain | Can be bypassed (translation, encoding), false positives on legitimate content |
| D. Pick the Anthropic SDK and its message roles right away | Native roles | Couples the domain to a provider; the SDK choice belongs to TK-54 |

## Decision
Option A, in `packages/domain` (files `untrusted.ts`, `trusted.ts`, `llm-prompt.ts`, `llm-output.ts`, `llm-errors.ts`).
- `Untrusted(origin, value)`: origin from a closed list of nine values, private content, frozen instance, masked in interpolation, JSON and `util.inspect` (`[untrusted:<origin>]`). Explicit read through `revealUntrusted`, reserved for framing.
- `Trusted`: a Koklo instruction, built only by the `trusted` template tag, with no interpolation at all (values typed `never`, runtime error otherwise).
- `framePrompt({ instructions, data, nonce })`: `system` = fixed policy then instruction; `user` = one `<<<DATA n origin=… nonce=…>>>` / `<<<END n nonce=…>>>` block per datum. The nonce (16 to 64 alphanumeric characters) is **provided by the caller**: the domain has neither randomness nor clock. Control characters (except `\n` and `\t`) and bidirectional/invisible marks (U+00AD, U+061C, U+200B–U+200F, U+2028–U+202E, U+2060–U+2064, U+2066–U+2069, U+FEFF, tags U+E0000–U+E007F) are replaced with U+FFFD; content that holds the nonce or a delimiter sequence, **ignoring case and width** (NFKC folding then lower case), is **rejected** (`UntrustedDelimiterCollisionError`, by rank, never by content), with no silent escaping.
- `validateLlmOutput(unvalidated(raw), parse)`: the only path to `Validated<T>`, a frozen object `{ status: "proposal", value }`. A `parse` failure becomes `LlmInvalidOutputError` without repeating the output or the `parse` message.
- **Port (50b)**: `interface LlmProvider { id; complete(request): Promise<LlmResponse> }`, one operation, stateless, no streaming, no tools. `LlmRequest` = model, `LlmCredential`, `FramedPrompt`, wanted output (`text` or `json` with a schema), **required** `LlmBudget`, temperature, abort signal, trace (`purpose`, `correlationId` matching `[A-Za-z0-9._:-]{1,64}`, never content). `LlmResponse` = `Unvalidated`, stop reason, usage, provider and model actually served.
- **Providers**: closed list `anthropic | openai | google` (BYOK, source of the `provider` column of TK-51); `fake` (`LLM_TEST_PROVIDER_ID`) is only served by the test fake and is never stored. Only `llm-provider-id.ts` names a provider (boundary test).
- **Budget**: output tokens, duration, prompt size and cost in micro-dollars, all required and positive integers, capped by the domain (32,000 tokens, 120 s, 400,000 characters, **$5 per call** = 5,000,000 µ$). `assertWithinBudget`: invalid field -> `InvalidLlmBudgetError`, overrun -> `LlmBudgetExceededError { limit }`.
- **`LlmCredential`**: opaque BYOK key (private field, frozen instance with no own property, constructor protected by a module token). Template, `String`, JSON, `util.inspect` and `console` render `[redacted]`; only `revealLlmCredential` returns the key, at the last moment, in the adapter. Validation: string, not empty, at most 512 characters, no control character (`InvalidLlmCredentialError(reason)`, never the value).
- **Typed errors**: root `LlmProviderError { operation, provider?, status? }` and ten subclasses (auth, rate, quota, timeout, abort, budget, context, refusal, model, unavailability) plus `LlmInvalidOutputError` (`operation = "validate"`, now rooted under the root). The constructor only accepts known and valid fields (operation `[a-z][a-z0-9-]{0,39}`, provider from the closed list, HTTP status 100 to 599), ignores the rest and carries **no `cause`**.
- **Adapter guard**: `assertLlmRequest(request)`, called before any network, checks in order the model, the key (`isLlmCredential`), the prompt (`isFramedPrompt`), the wanted output, the temperature (0 to 2), the signal, the trace (`InvalidLlmRequestError(reason)`), then the budget, then an already aborted signal (`LlmAbortedError`).
- **Hardening from the 50a review**: `FramedPrompt` carries a private `#brand` mark and `Validated` is registered in a `WeakSet` (`isFramedPrompt`, `isValidated` recognize neither a copy, nor `Object.create`, nor a forged object); `framePrompt` validates each origin again (`isUntrustedOrigin`); `trusted` requires frozen `strings` and `strings.raw` of the same length; `validateLlmOutput` refuses an asynchronous or thenable `parse` without calling `then` and neutralizes the promise (no unhandled rejection); `InvalidUntrustedOriginError` no longer repeats the offending value.
- **Frozen snapshot (50c, TOCTOU)**: `assertLlmRequest` reads each field of the request **only once** and returns a deeply frozen snapshot (budget and trace copied, JSON schema cloned with `structuredClone` then frozen; prompt, key and signal, already opaque, are kept). The adapter and the fake only use this snapshot, never the original request: an accessor or an object mutated after the guard can no longer change the budget or the model actually called (TOCTOU).
- **Hardening of batch 50c**: `LlmInvalidOutputError.reason` belongs to the closed list `LLM_INVALID_OUTPUT_REASONS` (`shape | not-synchronous`, any other reason becomes `shape`); `retryAfterMs` is truncated and capped at `LLM_MAX_RETRY_AFTER_MS` (1 h); a `null` or missing diagnostic gives `operation = "unknown"`; the signal must be a real `AbortSignal`; the model holds neither `/` nor `..` (`claude-sonnet-4.5` and `gpt-4o:2024` stay valid); lone surrogates in the data are replaced with U+FFFD before neutralization.
- **`@koklo/domain/testing` (50c)**: `./testing` subpath of the package (`types` and `default` pointing to `dist/testing`, like `@koklo/github/testing`), outside the public index. It exports `FakeLlm` (scripted `fake` provider, deterministic, with no clock, randomness or timer, which never records the key), `FakeLlmScriptExhaustedError` and the conformance suite `runLlmConformance(name, factory, { describe, it })` with its 11 cases. The test engine is passed by the caller: the domain does not import vitest. TK-54 will run the same suite on the adapter. Rejected alternative: a `packages/llm` package, which can be moved later without changing the port.
- The Anthropic SDK is not chosen here: deferred to TK-54 (dedicated ADR).

## Consequences
- An LLM adapter can only receive a `FramedPrompt` and only returns an `Unvalidated`; the compiler guarantees it.
- The caller must generate an unpredictable nonce per call (adapter, outside the domain) and handle the collision error (remove or refuse the datum).
- Neither data content, nor prompts, nor outputs appear in errors or logs (see `quality-and-operations.md`).
- An adapter calls `assertLlmRequest` first, maps provider failures to the typed errors (no `cause`, no header, no response body) and only reads the key with `revealLlmCredential`.

### Accepted limits
- Framing **reduces** the risk of prompt injection, it does not remove it: a model can still follow an instruction held in a block.
- A validated output remains a **proposal**: a human validates it before any effect (vision §6.3).
- `revealUntrusted` (and `Untrusted.reveal`) stays **exported** by the public index (restricting it would break the already tested public API), but its use is **confined by a source test** (50c): in production, only `untrusted.ts` and `llm-prompt.ts` reference it (walk of `packages/` and `apps/`). A new caller makes this test fail.
- **Forging `trusted` with a frozen array**: the `trusted` tag checks that `strings` and `strings.raw` are frozen, of the same length and without interpolation, but code that calls `trusted` as an ordinary function with a frozen array it built itself can put any text in it, and so forge a trusted instruction from data. This is an accepted limit: nominal typing protects against oversight, not against hostile code already running in the process; review keeps calls to `trusted` as template literals.
- TOCTOU is closed for the fields of the request (frozen snapshot), not for an already opaque and immutable prompt or key, nor for a `signal` that can be aborted after the guard (intended behaviour).
- Homoglyphs that NFKC does not fold (Cyrillic, Greek) are not detected as delimiters; they are harmless, because only the real delimiter closes a block.
- A thenable `parse` is refused, but a `parse` that schedules an asynchronous effect elsewhere remains the caller's business.
- The cost cap ($5) is checked on the value declared in the budget; computing the real cost from the prices belongs to the adapters (TK-54).
- The nonce only has value if it is unpredictable; the domain cannot check it beyond its format.

## Addendum (KO-208): modules and the agent
- A module writes its instructions for Koklo as a `Trusted` (`trusted` template tag, re-exported by `@koklo/kit`, which depends on the pure `@koklo/domain` for it), in the module's `src/agent/`. `defineProposal` takes nothing else: a string is a type error.
- The agent is not on `OperationContext`. The platform hands it to the `run` generated by `defineProposal` and to no other operation, so a module cannot call a model; `@koklo/llm` and the AI SDK stay out of modules (checked by `agent-architecture.test.ts`).

## Evidence
Suite `pnpm --filter @koklo/domain test` (tests `untrusted`, `llm-prompt`, `llm-output`, `untrusted-purity`, `llm-hardening-50c`, `fake-llm`, `llm-conformance`, `testing-export`), including the parameterized test of the acceptance criterion (9 origins x 11 contents).
