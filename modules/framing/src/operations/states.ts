import { z } from "@koklo/kit";
import { FRAMING_DELIVERABLES } from "../domain/deliverables.ts";
import { message } from "../messages.ts";

/**
 * Freezing a deliverable for a version, or setting it aside (KO-407), without their `run`: they write
 * `version_deliverables`, a core table a module does not reach, so the API implements them
 * (`apps/api/src/operations/framing.ts`), like `framing.overview`.
 */
const input = z.object({
  projectId: z.uuid(),
  deliverable: z.enum(FRAMING_DELIVERABLES),
  /** `0.2.0` or `v0.2.0`; the current version when left out. */
  version: z.string().trim().max(32).optional(),
});

/** One line, typed by the person; line breaks pasted in it are joined. */
const Reason = z
  .string()
  .max(200)
  .transform((value) => value.replace(/[\p{Cc}\u2028\u2029]+/gu, " ").trim())
  .pipe(z.string().min(1));

const output = z.object({
  /** `0.1.0`. */
  version: z.string(),
  deliverable: z.enum(FRAMING_DELIVERABLES),
  state: z.enum(["open", "frozen", "dismissed"]),
  /** False when the deliverable already was in that state: nothing was written or logged. */
  changed: z.boolean(),
});

export type FramingChange = z.infer<typeof output>;

/** The activity log entry; none when nothing changed. */
const logged =
  (
    key:
      | "framing.log.frozen"
      | "framing.log.reopened"
      | "framing.log.dismissed"
      | "framing.log.restored",
  ) =>
  ({ output: result }: { output: FramingChange }) =>
    result.changed
      ? message(key, { deliverable: result.deliverable, version: result.version })
      : null;

const change = { permission: "framing.manage", effect: "write", output } as const;

export const freezeSpec = {
  ...change,
  id: "framing.freeze",
  // Freezing and reopening are human gestures (KO-911): no agent token does them, whatever its person's role.
  humanOnly: true,
  summary:
    "Freezes a deliverable for a version that is not signed yet: what it holds for that version no longer changes until it is reopened. The Functional spec (`functional`) is refused while a feature is still to review, when no feature is planned for the version, or while Koklo writes. The Design (`design`, with the Design module on, KO-711) is refused until the client validated the design system, the list of screens is validated and every screen planned for the version is validated by the client. The other deliverables have nothing to freeze yet.",
  input,
  log: logged("framing.log.frozen"),
};

export const reopenSpec = {
  ...change,
  id: "framing.reopen",
  humanOnly: true,
  summary:
    "Reopens a deliverable frozen for a version that is not signed yet, so that it can change.",
  input,
  log: logged("framing.log.reopened"),
};

export const dismissSpec = {
  ...change,
  id: "framing.dismiss",
  summary:
    'Sets a deliverable aside for a version that is not signed yet ("Not for this version"), with a short reason. Koklo does not propose it for that version. A frozen deliverable is reopened first.',
  input: input.extend({ reason: Reason }),
  log: logged("framing.log.dismissed"),
};

export const restoreSpec = {
  ...change,
  id: "framing.restore",
  summary: "Brings back a deliverable set aside for a version that is not signed yet.",
  input,
  log: logged("framing.log.restored"),
};
