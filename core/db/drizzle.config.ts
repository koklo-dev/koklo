import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: [
    "./src/auth-schema.ts",
    "./src/access-schema.ts",
    "./src/agents-schema.ts",
    "./src/schema.ts",
    "./src/events-schema.ts",
    "./src/notifications-schema.ts",
    "./src/limits-schema.ts",
    "./src/privacy-schema.ts",
  ],
  out: "./migrations",
});
