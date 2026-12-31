import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "node",
    globals: true,
    include: [
      "**/__tests__/**/*.test.ts", "**/__tests__/**/*.test.tsx",
      "lib/design-system/status-tone.test.ts",
      "lib/{club-operations,discipline,org,sponsoring}/*.test.mts",
      // CR084 browser regression lives beside the adaptive navigation component.
      "components/sce/navigation/__tests__/adaptive-navigation.browser.test.mts",
    ],
    exclude: ["node_modules", ".next"],
    setupFiles: ["./vitest.setup.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json-summary"],
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "."),
      "next/server": path.resolve(__dirname, "node_modules/next/server.js"),
      "server-only": path.resolve(__dirname, "vitest.server-only-stub.ts"),
    },
  },
});
