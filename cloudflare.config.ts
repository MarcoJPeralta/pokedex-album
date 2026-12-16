import { bindings, defineConfig } from "cf/config";
import * as entrypoint from "./worker/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "pokedex-album",
    compatibilityDate: "2026-12-08",
    entrypoint,
    // Optional secrets GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET enable Google sign-in;
    // they are typed in worker/env.d.ts and set with `cf workers secrets update`.
    env: {
      DB: bindings.d1({ name: "pokedex-album-db" }),
    },
    assets: {
      notFoundHandling: "single-page-application",
      runWorkerFirst: ["/api/*"],
    },
    observability: {
      enabled: true,
      logs: { enabled: true },
      traces: { enabled: true },
    },
  },
});
