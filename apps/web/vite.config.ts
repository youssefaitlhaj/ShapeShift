import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

/*
 * Where /api is forwarded.
 *
 * Inside the dev container the API is a sibling process on port 3000. Running
 * the web app on the host instead, 3000 is whatever else that machine happens
 * to be running -- and the first symptom is the sign-in form reporting that it
 * received HTML instead of JSON, because some other project answered.
 *
 * Set API_TARGET to override, e.g. API_TARGET=http://localhost:3100 when the
 * API is in Docker with a remapped port.
 */
const API_TARGET = process.env["API_TARGET"] ?? "http://localhost:3000";

export default defineConfig({
  plugins: [
    react(),
    /*
     * The service worker, which is what makes the app openable with no
     * connection at all rather than merely survivable once it is already open.
     *
     * Generated rather than hand-written on purpose: precache manifests are
     * keyed by content hash, and the classic failure of a hand-rolled worker is
     * serving last week's JavaScript forever because the cache was never
     * invalidated correctly.
     */
    VitePWA({
      // The app already ships its own manifest and icons; injectManifest-style
      // ownership is unnecessary, but so is letting the plugin overwrite them.
      manifest: false,
      registerType: "prompt",
      workbox: {
        /*
         * The food table (public/foods) is precached too: food search has to
         * work with no signal, and it is the one data file the app ships.
         */
        globPatterns: ["**/*.{js,css,html,png,webmanifest,woff2}", "foods/*.json"],
        /*
         * Never cache the API.
         *
         * Data comes from localStorage, so there is nothing to gain -- and a
         * cached 401 or a stale /sync snapshot would be actively harmful: the
         * merge would reconcile against a snapshot that is no longer true.
         */
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            urlPattern: /^\/api\//,
            handler: "NetworkOnly",
          },
          /*
           * Exercise demo photos (~8 MB in all) are too many to precache, so each
           * is kept the first time it is shown and works offline from then on.
           */
          {
            urlPattern: /\/exercises\/[^/]+\/[01]\.jpg$/,
            handler: "CacheFirst",
            options: { cacheName: "exercise-photos", expiration: { maxEntries: 200 } },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: {
      // Point at core's source, not its build output: the engine then hot-reloads
      // with the UI and no build step sits between changing a formula and seeing it.
      "@shapeshift/core": fileURLToPath(new URL("../../packages/core/src/index.ts", import.meta.url)),
    },
  },
  // `vite preview` serves the real build, which is the only way to exercise the
  // service worker -- it is not registered by the dev server.
  preview: {
    host: "0.0.0.0",
    port: 5173,
    proxy: {
      "/api": {
        target: API_TARGET,
        rewrite: (path: string) => path.replace(/^\/api/, ""),
      },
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
        /*
         * Overridable, because port 3000 is a popular address. Running the web
         * app outside the container -- where 3000 may be some other project --
         * would otherwise proxy the API quietly to the wrong server, and the
         * first sign of it is a JSON parse error at sign-in.
         */
        target: API_TARGET,
        rewrite: (path) => path.replace(/^\/api/, ""),
        configure: (proxy) => {
          // Printed once at startup so the target is never a guess.
          console.log(`  ➜  API requests proxied to: ${API_TARGET}`);
          // Without this, an unreachable API produces a Vite HTML error page,
          // which the client then tries to parse as JSON.
          proxy.on("error", (_err, _req, res) => {
            const socket = res as unknown as { writeHead?: unknown };
            if (typeof socket.writeHead !== "function") return;
            const response = res as import("node:http").ServerResponse;
            response.writeHead(502, { "Content-Type": "application/json" });
            response.end(
              JSON.stringify({ error: "The API isn't reachable from the dev server." }),
            );
          });
        },
      },
    },
  },
});
