import { defineApp, defineModule, z } from "@koklo/kit";
import { mockupsComments, mockupsDrawings } from "./src/db/tables.ts";
import { DOCUMENT_KIND, MOCKUP_KIND } from "./src/domain/spec.ts";
import { readCheck } from "./src/operations/check.ts";
import { clientScreen, requestChange, validateScreen } from "./src/operations/client.ts";
import {
  listComments,
  pinComment,
  replyComment,
  resolveComment,
} from "./src/operations/comments.ts";
import { drawMockup } from "./src/operations/draw.ts";
import {
  abandonDrawing,
  listDrawings,
  pushMockup,
  readInstructions,
  reportDrawing,
  startDrawing,
} from "./src/operations/drawings.ts";
import { compareMockups, readMockup } from "./src/operations/mockup.ts";
import { askRetouch, retouchMockup } from "./src/operations/retouch.ts";
import { listScreens } from "./src/operations/screens.ts";
import { sendToClient } from "./src/operations/send.ts";
import { privacy } from "./src/privacy.ts";
import { mockupsSeed } from "./src/seed.ts";

export { type CheckInput, checkMockup, type MockupCheck } from "./src/domain/check.ts";
export { drawingInstructions } from "./src/domain/instructions.ts";
export { sanitizeDocument } from "./src/domain/sanitize.ts";
export { type SaveInput, type SaveResult, saveMockup } from "./src/domain/save.ts";
export { DOCUMENT_KIND, MOCKUP_KIND } from "./src/domain/spec.ts";
export { mockupsMessages } from "./src/messages.ts";
export type { CheckRead } from "./src/operations/check.ts";
export type { ClientScreenRead } from "./src/operations/client.ts";
export type { CommentsRead } from "./src/operations/comments.ts";
export type { DrawRead } from "./src/operations/draw.ts";
export type { DrawingRead, PushRead } from "./src/operations/drawings.ts";
export type { MockupRead } from "./src/operations/mockup.ts";
export type { AskRetouchRead, RetouchRead } from "./src/operations/retouch.ts";
export type { ScreensRead } from "./src/operations/screens.ts";
export type { SendRead } from "./src/operations/send.ts";

/** The app's id: the Design sheet's "open in Mockups" button opens it (KO-801). */
export const MOCKUPS_APP = "mockups";

/** One screen for every route, so the window keeps what it read from one screen to the next. */
const screen = () => import("./src/ui/app/mockups-screen.tsx");

/**
 * The Mockups module (sprint 8, KO-801): the screens of the validated list, drawn one at a time in their own app, next
 * to the Design that lists them (Jo's rule: Design frames, Mockups draws). Its window lists the journeys and their
 * screens with where each stands, and opens a screen on its canvas, the main support's frame, with the Agent, Retouche
 * and Avis tabs beside it (filled by KO-804 to KO-809). It reads the Design's screens and supports through the
 * Design's own operations, and its own mockups (`design/mockups/S-nn.yaml`, the kind `mockups.mockup` whose codec is in
 * `core/sync`). A preview module, off unless `KOKLO_PREVIEW_MODULES` lists it (with `design`).
 */
export const mockups = defineModule({
  id: "mockups",
  name: "Mockups",
  color: "#1e293b",
  spaces: ["product"],
  // Every operation uses the Design's permissions (the sprint's decision): reading a mockup is reading the Design.
  permissions: [],
  requires: ["design"],
  operations: [
    listScreens,
    readMockup,
    compareMockups,
    readCheck,
    startDrawing,
    abandonDrawing,
    reportDrawing,
    listDrawings,
    pushMockup,
    readInstructions,
    drawMockup,
    sendToClient,
    retouchMockup,
    askRetouch,
    // Marie's side (KO-808): a screen sent to her, on her supports, and her answer.
    clientScreen,
    validateScreen,
    requestChange,
    // Her pinned words and the team's answers (KO-809).
    listComments,
    pinComment,
    replyComment,
    resolveComment,
  ],
  tables: [mockupsDrawings, mockupsComments],
  migrations: new URL("./src/db/migrations/", import.meta.url),
  privacy,
  seed: mockupsSeed,
  entities: [{ kind: MOCKUP_KIND }, { kind: DOCUMENT_KIND }],
  events: {
    // A screen has a new revision of its mockup (`saveMockup`): pushed by a local agent, drawn by Koklo or retouched.
    "mockups.revised": z.object({
      screen: z.string(),
      revision: z.number().int(),
      supports: z.array(z.enum(["phone", "desktop", "tablet"])),
      drawnBy: z.enum(["agent", "koklo", "person"]),
      removed: z.number().int(),
    }),
    // A drawing session was launched, reported its steps, was pushed or abandoned (KO-804): the screens read again.
    "mockups.drawingChanged": z.object({
      drawing: z.uuid(),
      screen: z.string(),
      state: z.enum(["running", "pushed", "failed", "abandoned"]),
      steps: z.number().int(),
    }),
    // The client pinned a word, the team answered it, resolved it or opened it again (KO-809): the Avis tab reads again.
    "mockups.commentsChanged": z.object({
      screen: z.string(),
      comment: z.uuid(),
      change: z.enum(["pinned", "replied", "resolved", "reopened"]),
    }),
  },
  apps: [
    defineApp({
      id: MOCKUPS_APP,
      title: "mockups.app.title",
      subtitle: "mockups.app.subtitle",
      icon: "draw",
      color: "#1e293b",
      permission: "design.read",
      routes: [
        { path: "/", load: screen },
        { path: "/screen/$screen", load: screen },
      ],
      // The journeys and their screens come from the screen: the list is content.
      sidebar: [],
      dynamicSidebar: true,
      pathInUrl: true,
      // No tile, as the Design: it opens from a screen's sheet (its "open in Mockups" button), from Koklo's links, and from
      // the dock once minimized; the dock stays the project's journey (boards FinMaquettes*).
      desktop: { page: "hidden" },
    }),
  ],
});
