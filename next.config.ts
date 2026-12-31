import { workspaceReaderTrial } from "./lib/db/workspace-reader-trial";
import path from "node:path";

import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { buildSecurityHeaderRules } from "./lib/security/headers";

const withNextIntl = createNextIntlPlugin();

/** Force a single Yjs ESM entry in browser bundles (avoids mjs+cjs double init). */
const YJS_BROWSER_ENTRY = path.join(process.cwd(), "node_modules/yjs/dist/yjs.mjs");

const workspaceReader = workspaceReaderTrial(process.env);
const previewReader = process.env.VERCEL_ENV === "preview" &&
  process.env.SCE_MEETING_READER === "1" && !!process.env.SCE_ISOLATED_PREVIEW_FINGERPRINT;

const previewDriver = previewReader && process.env.SCE_CAPACITY_TRIAL === "1" &&
  process.env.SCE_DATA_ENVIRONMENT === "PREVIEW" &&
  process.env.SCE_ISOLATED_PREVIEW_FINGERPRINT === process.env.SCE_DATA_DATABASE_FINGERPRINT &&
  process.env.SCE_BUNDLE_PG === "1";

export const nextConfig: NextConfig = {
  serverExternalPackages: [
    "sce-billing-nodemailer",
    ...(previewDriver ? ["sce-meeting-reader", "sce-preview-driver"] :
      previewReader || workspaceReader ? ["sce-meeting-reader"] : []),
  ],
  poweredByHeader: false,
  // Avoid compiling unrelated route modules on every fresh full Node server.
  // Authorization and request-specific module loading remain unchanged.
  experimental: { preloadEntriesOnStart: false },
  transpilePackages: [
    "yjs",
    "@tiptap/y-tiptap",
    "@tiptap/extension-collaboration",
    "@tiptap/extension-collaboration-caret",
  ],
  turbopack: {
    resolveAlias: {
      ...(previewDriver ? { "@/lib/db/driver": "sce-preview-driver" } : {}),
      ...(previewReader || workspaceReader ? { "@/lib/db/reader-factory": "sce-meeting-reader" } : {}),
      ...(workspaceReader ? { "@/lib/db/reader-exclusions": "./generated/reader-exclusions.js" } : {}),
      yjs: "./node_modules/yjs/dist/yjs.mjs",
    },
  },
  webpack: (config, { isServer }) => {
    if (!isServer) {
      config.resolve.alias = {
        ...config.resolve.alias,
        yjs: YJS_BROWSER_ENTRY,
      };
    }
    return config;
  },
  typescript: {
    tsconfigPath: "tsconfig.build.json",
  },
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "*.public.blob.vercel-storage.com",
        pathname: "/**",
      },
    ],
  },
  async headers() {
    return buildSecurityHeaderRules(process.env);
  },
};

export default withNextIntl(nextConfig);
