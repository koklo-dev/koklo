import { defineApp, defineModule } from "@koklo/kit";
import { IDEA_PAGE_KIND } from "./src/domain/pages.ts";
import { dismissPage, restorePage } from "./src/operations/dismiss.ts";
import { getIdea } from "./src/operations/get.ts";
import { updatePage } from "./src/operations/update.ts";
import { privacy } from "./src/privacy.ts";

export { ideaMessages } from "./src/messages.ts";

/**
 * The Idea module (KO-201, KO-202): the project's first step, written as a few short pages, saved as they are typed. Its window is loaded lazily, so
 * this manifest stays readable by the API and the worker, which never load a screen. In development the desktop finds
 * every `modules/<id>/koklo.module.ts` by itself: there is nothing to register.
 */
export const idea = defineModule({
  id: "idea",
  name: "Idea",
  // Amber: the Idea's color on the mockups (`#f59e0b`); purple belongs to Koklo.
  color: "#f59e0b",
  spaces: ["product"],
  permissions: ["idea.read", "idea.write"],
  operations: [getIdea, updatePage, dismissPage, restorePage],
  // The pages are spec elements; their codec is registered in `core/sync` (`ideaPageCodec`, CONTRIBUTING rule 2).
  entities: [{ kind: IDEA_PAGE_KIND }],
  // GDPR export and erasure (KO-027): required as soon as a table holds person data.
  privacy,
  apps: [
    defineApp({
      id: "idea",
      title: "idea.app.title",
      icon: "lightbulb",
      subtitle: "idea.app.subtitle",
      permission: "idea.read",
      // One route per page; the screen picks the page from the path. The sidebar has no icons: these are pages.
      routes: [
        { path: "/", load: () => import("./src/ui/app/idea-screen.tsx") },
        { path: "/pour-qui", load: () => import("./src/ui/app/idea-screen.tsx") },
        { path: "/objectifs", load: () => import("./src/ui/app/idea-screen.tsx") },
        { path: "/perimetre", load: () => import("./src/ui/app/idea-screen.tsx") },
        { path: "/concurrence", load: () => import("./src/ui/app/idea-screen.tsx") },
      ],
      sidebar: [
        { id: "besoin", label: "idea.sidebar.besoin", route: "/", group: "idea.sidebar.group" },
        {
          id: "pour-qui",
          label: "idea.sidebar.pourQui",
          route: "/pour-qui",
          group: "idea.sidebar.group",
        },
        {
          id: "objectifs",
          label: "idea.sidebar.objectifs",
          route: "/objectifs",
          group: "idea.sidebar.group",
        },
        {
          id: "perimetre",
          label: "idea.sidebar.perimetre",
          route: "/perimetre",
          group: "idea.sidebar.group",
        },
        {
          id: "concurrence",
          label: "idea.sidebar.concurrence",
          route: "/concurrence",
          group: "idea.sidebar.group",
        },
      ],
      // Page 1 of the project desktop, first of the journey.
      desktop: { page: "journey", order: 1 },
    }),
  ],
});
