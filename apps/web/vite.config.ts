import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const api = process.env.API_URL ?? "http://localhost:4000";

export default defineConfig({
  plugins: [react()],
  // Modules found in the repository in development (KO-015) resolve React from their own folder: one copy only.
  resolve: { dedupe: ["react", "react-dom"] },
  build: {
    // The @koklo/ui tokens are declared once on :root with light-dark() and resolved where they are used, so a subtree
    // with data-theme picks its own mode. Lowering light-dark() for older browsers resolves them on :root instead,
    // where no colour scheme is set: every token then holds two colours, an invalid value, and surfaces turn
    // transparent. Target browsers that support light-dark() natively so the minifier keeps it as written.
    cssTarget: ["chrome123", "edge123", "firefox120", "safari17.5"],
  },
  server: {
    port: 5173,
    proxy: {
      "/rpc": api,
      "/api": api,
      "/mcp": api,
      // The MCP authorization's metadata (KO-910).
      "/.well-known/oauth-": api,
      "/events": { target: api, changeOrigin: true },
    },
  },
});
