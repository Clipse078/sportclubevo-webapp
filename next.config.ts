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
  serverExternalPackages: previewDriver ? ["sce-meeting-reader", "sce-preview-driver"] :
    previewReader || workspaceReader ? ["sce-meeting-reader"] : [],
  poweredByHeader: false,
  experimental: {
    // Turbopack's documented graph partitioner limits unnecessary route CSS
    // carried by shared bundles. Validate exact signed-in matched labs before
    // release; never bypass the existing stylesheet order or performance gates.
    cssChunking: "graph",
  },
  transpilePackages: [
    "yjs",
    "@tiptap/y-tiptap",
    "@tiptap/extension-collaboration",
    "@tiptap/extension-collaboration-caret",
  ],
  turbopack: {
    resolveAlias: {
      ...(process.env.SCE_ROOT_STYLES === "1" ? { "@/app/root-styles": "./generated/root-styles.ts" } : {}),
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
    return [
      ...buildSecurityHeaderRules(process.env),
      {
        source: "/sce-styles/:hash([a-f0-9]{24}).css",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },
};

export default withNextIntl(nextConfig);
