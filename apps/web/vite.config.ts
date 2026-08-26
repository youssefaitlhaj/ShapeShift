import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      // Point at core's source, not its build output: the engine then hot-reloads
      // with the UI and no build step sits between changing a formula and seeing it.
      "@shapeshift/core": fileURLToPath(new URL("../../packages/core/src/index.ts", import.meta.url)),
    },
  },
  server: {
    host: "0.0.0.0",
    port: 5173,
    watch: { usePolling: true },
    /*
     * The API is proxied under /api rather than called on its own port.
     *
     * That keeps the browser talking to a single origin, which means no CORS
     * preflights and -- more importantly -- the session cookie is a plain
     * same-origin cookie. Calling the API on another port would force
     * SameSite=None, which is a much weaker CSRF posture than SameSite=Strict.
     */
    proxy: {
      "/api": {
        target: "http://localhost:3000",
        rewrite: (path) => path.replace(/^\/api/, ""),
      },
    },
  },
});
