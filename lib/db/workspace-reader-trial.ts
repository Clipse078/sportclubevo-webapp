/** Disposable Frankfurt Preview only. Build and server must agree on isolation. */
export function workspaceReaderTrial(env: NodeJS.ProcessEnv) {
  return env.VERCEL_ENV === "preview" && env.SCE_STREAM_SHELL_TRIAL === "1" &&
    env.VERCEL_GIT_COMMIT_REF === "codex/sce-vereinsentwicklung-workspace" &&
    env.SCE_DATA_ENVIRONMENT === "PREVIEW" && !!env.SCE_ISOLATED_PREVIEW_FINGERPRINT &&
    env.SCE_ISOLATED_PREVIEW_FINGERPRINT === env.SCE_DATA_DATABASE_FINGERPRINT &&
    env.SCE_CAPACITY_TRIAL !== "1" && env.SCE_MEETING_READER !== "1";
}

// Conservative fallback. Even a name collision must prefer the complete schema.
export function needsFullReader(value: unknown, omitted: ReadonlySet<string>, depth = 0): boolean {
  if (!value || typeof value !== "object") return false;
  if (depth > 32) return true;
  for (const key of Object.keys(value)) {
    if (omitted.has(key) || key === "_count" || key === "relationLoadStrategy") return true;
    if (needsFullReader((value as Record<string, unknown>)[key], omitted, depth + 1)) return true;
  }
  return false;
}
