import { defineModule, z } from "@koklo/kit";
import { sayHello } from "./src/operations/say-hello.ts";
import { seal } from "./src/operations/seal.ts";
import { wave } from "./src/operations/wave.ts";

export { exampleMessages } from "./src/messages.ts";

/**
 * The smallest complete module: one read, one write and one irreversible operation, served on the three doors (KO-003,
 * KO-004). It is the reference the module template starts from (KO-015) and the module the platform tests run against.
 */
export const example = defineModule({
  id: "example",
  name: "Example",
  color: "#0f766e",
  spaces: ["product"],
  permissions: ["example.read", "example.write"],
  operations: [sayHello, wave, seal],
  events: {
    "example.waved": z.object({ projectId: z.uuid(), name: z.string() }),
  },
});
