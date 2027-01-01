/** One request-local settling window. Faster server reads can render without
 * an unnecessary streamed reveal; slower reads keep their original promise,
 * accessible fallback and failure handling. This is not a data/cache timeout. */
export type InitialRenderResult<T> = {kind: "ready"; value: T} | {kind: "pending"};
export const SCE_INITIAL_RENDER_BUDGET_MS = 100;

export async function resolveBeforeInitialRenderDeadline<T>(
  value: Promise<T>,
  deadline: number,
): Promise<InitialRenderResult<T>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      value.then(result => ({kind: "ready" as const, value: result})),
      new Promise<InitialRenderResult<T>>(resolve => {
        timer = setTimeout(() => resolve({kind: "pending"}), Math.max(0, deadline - performance.now()));
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
