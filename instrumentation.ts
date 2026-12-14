/** Instance milestone only. No database or user work during build or registration. */
export function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.VERCEL_ENV === "preview") {
    performance.mark("sce-runtime-registered");
  }
}
