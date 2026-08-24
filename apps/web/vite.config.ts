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
  server: { host: "0.0.0.0", port: 5173, watch: { usePolling: true } },
});
