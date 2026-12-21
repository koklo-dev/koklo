import { defineApp, defineModule } from "@koklo/kit";

const load = () => Promise.resolve({ default: () => <p>{[].length}</p> });

/** The Idea as a workspace module, with its shared view: what a client's desktop is fed with in the page tests. */
export const idea = defineModule({
  id: "idea",
  name: "Idea",
  color: "#f59e0b",
  spaces: ["product", "client"],
  permissions: ["idea.read"],
  operations: [],
  apps: [
    defineApp({
      id: "idea",
      title: "web.apps.features.title",
      icon: "lightbulb",
      permission: "idea.read",
      routes: [{ path: "/", load }],
      sidebar: [],
      desktop: { page: "journey", order: 1 },
      client: {
        title: "web.clientDesktop.label",
        icon: "menu_book",
        routes: [{ path: "/", load }],
        sidebar: [],
        order: 1,
      },
    }),
  ],
});
