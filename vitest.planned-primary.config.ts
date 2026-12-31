import { defineConfig, mergeConfig } from "vitest/config";
import base from "./vitest.config";
export default mergeConfig(base, defineConfig({test:{include:["scripts/stage/roster-planned-primary.offline.test.mjs"]}}));
