/** Preview-only startup. Never read user data during registration. */
export function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.VERCEL_ENV === "preview") {
    performance.mark("sce-runtime-registered");
    // Only on isolated Preview function invocation, never during build or local dev.
    // Share the request path's bounded pool and singleton. Do not block registration.
    if (process.env.AWS_LAMBDA_FUNCTION_NAME && process.env.SCE_EARLY_ENGINE === "1") {
      void import("./lib/db/prisma").then(({ preparePreviewEngine }) => {
        preparePreviewEngine();
      }).catch(() => console.warn("[SCE-DB] Preview startup deferred to request"));
    }
  }
}
