// Opt-in suite with disposable PostgreSQL. No application or hosted setup.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = fileURLToPath(new URL("../../", import.meta.url));
export default defineConfig({
  root,
  resolve: { alias: { "@": root } },
  test: {
    include: ["scripts/stage/*.offline.test.mjs"],
    environment: "node",
    hookTimeout: 45_000,
    fileParallelism: false,
  },
});
