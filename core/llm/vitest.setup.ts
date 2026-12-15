/**
 * No network call in CI (TK-54): any non-simulated global `fetch` fails loudly. The adapter
 * receives its simulated transport by injection; a call that would bypass the injection is detected here.
 */
globalThis.fetch = (() => {
  throw new Error("fetch global interdit en test : injecter un transport simulé");
}) as typeof fetch;
