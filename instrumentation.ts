/**
 * Isolated Preview experiment. Start the query engine in parallel with route
 * loading. PrismaPg checks out a connection only on the first actual query.
 * Never hold up server registration or replace the request's own error path.
 */
export function register() {
  if (
    process.env.NEXT_RUNTIME !== "nodejs" ||
    process.env.VERCEL_ENV !== "preview" ||
    process.env.SCE_DATA_ENVIRONMENT !== "PREVIEW" ||
    !process.env.SCE_ISOLATED_PREVIEW_FINGERPRINT ||
    !process.env.DATABASE_URL ||
    process.env.NEXT_PHASE === "phase-production-build"
  ) return;

  const start = performance.now();
  void import("./lib/db/prisma").then(async ({ prisma }) => {
    const imported = performance.now();
    const connect = prisma.$connect;
    const constructed = performance.now();
    await connect();
    console.info("[sce-startup] imports=%d client=%d engine=%d",
      Math.round(imported - start), Math.round(constructed - imported),
      Math.round(performance.now() - constructed));
  }).catch(() => {
    // No secrets or driver messages. Real queries still fail closed.
    console.warn("[sce-startup] engine unavailable");
  });
}
