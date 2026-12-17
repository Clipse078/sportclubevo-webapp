/** Preview-only startup. Never read user data during registration. */
export function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.VERCEL_ENV === "preview") {
    performance.mark("sce-runtime-registered");
    // Only on isolated Preview function invocation, never during build or local dev.
    // Share the request path's bounded pool and singleton. Do not block registration.
    // VERCEL_REGION is runtime-only. Fluid instances need not expose AWS metadata.
    // Check the data boundary before importing the adapter, then preparePreviewEngine
    // checks it again before opening the singleton pool.
    if (
      (process.env.VERCEL_REGION || process.env.AWS_LAMBDA_FUNCTION_NAME) &&
      process.env.NEXT_PHASE !== "phase-production-build" &&
      process.env.SCE_EARLY_ENGINE === "1" &&
      process.env.SCE_CAPACITY_TRIAL === "1" &&
      process.env.SCE_DATA_ENVIRONMENT === "PREVIEW" &&
      process.env.SCE_ISOLATED_PREVIEW_FINGERPRINT &&
      process.env.SCE_ISOLATED_PREVIEW_FINGERPRINT === process.env.SCE_DATA_DATABASE_FINGERPRINT
    ) {
      performance.mark("sce-runtime-prepare");
      // Starting both imports together let synchronous client evaluation run
      // before the pool callback. Begin the handshake first, without awaiting I/O.
      void import("./lib/db/runtime-pool").then(({ startPreviewPool }) => {
        startPreviewPool();
        return import("./lib/db/prisma");
      }).then(({ preparePreviewEngine }) => {
        performance.mark("sce-runtime-adapter");
        preparePreviewEngine();
      }).catch(() => console.warn("[SCE-DB] Preview startup deferred to request"));
    }
  }
}
