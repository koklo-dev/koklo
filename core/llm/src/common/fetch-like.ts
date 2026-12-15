/** Injectable HTTP transport: `fetch` in production, a simulated transport in tests. */
export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;
