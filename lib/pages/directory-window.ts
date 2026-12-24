/** Validate API pagination before passing take/skip to Prisma. */
export function directoryWindow(params: URLSearchParams, defaultLimit: number) {
  const limit = Number(params.get("limit"));
  const offset = Number(params.get("offset"));
  return {
    limit: Number.isSafeInteger(limit) && limit > 0 ? Math.min(limit, 200) : defaultLimit,
    offset: Number.isSafeInteger(offset) && offset >= 0 && offset <= 2_147_483_647 ? offset : 0,
  };
}
