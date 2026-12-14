import { startApi } from "./server.ts";

/** The shipped API (`node src/main.ts`, the image's command). `pnpm dev` starts `src/testing/dev-stack.ts`. */
await startApi();
