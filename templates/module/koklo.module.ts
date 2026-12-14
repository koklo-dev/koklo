import { defineApp, defineModule, defineWidget } from "@koklo/kit";
import { checkTitle } from "./src/operations/check-title.ts";
import { privacy } from "./src/privacy.ts";

export { moduleTemplateMessages } from "./src/messages.ts";

/**
 * The Module template module. Its window and its widget are loaded lazily, so this manifest stays readable by the
 * API and the worker, which never load a screen. In development the desktop finds every `modules/<id>/koklo.module.ts`
 * by itself: there is nothing to register.
 */
export const moduleTemplate = defineModule({
  id: "module-template",
  name: "Module template",
  color: "#0f766e",
  spaces: ["product"],
  permissions: ["module-template.read", "module-template.write"],
  operations: [checkTitle],
  // GDPR export and erasure (KO-027): required as soon as a table holds person data.
  privacy,
  apps: [
    defineApp({
      id: "module-template",
      title: "moduleTemplate.app.title",
      icon: "widgets",
      permission: "module-template.read",
      routes: [
        { path: "/", load: () => import("./src/ui/app/module-template-screen.tsx") },
        { path: "/about", load: () => import("./src/ui/app/module-template-screen.tsx") },
      ],
      sidebar: [
        { id: "home", label: "moduleTemplate.sidebar.home", icon: "home", route: "/" },
        { id: "about", label: "moduleTemplate.sidebar.about", icon: "info", route: "/about" },
      ],
      desktop: { page: "more" },
    }),
  ],
  widgets: [
    defineWidget({
      id: "module-template",
      title: "moduleTemplate.widget.title",
      sizes: ["medium", "small"],
      permissions: ["module-template.read"],
      emptyState: {
        message: "moduleTemplate.widget.empty",
        action: { label: "moduleTemplate.widget.open", route: "/" },
      },
      desktop: { page: "more" },
      load: () => import("./src/ui/widgets/module-template-widget.tsx"),
    }),
  ],
});
