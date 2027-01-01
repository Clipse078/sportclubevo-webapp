/** One request-local settling window. Faster server reads can render without
 * an unnecessary streamed reveal; slower reads keep their original promise,
 * accessible fallback and failure handling. This is not a data/cache timeout. */
export type InitialRenderResult<T> = {kind: "ready"; value: T} | {kind: "pending"};
export const SCE_INITIAL_RENDER_BUDGET_MS = 100;

/** Begin the original authorized server read inside one request-local timing
 * scope. The component receives its pending view and absolute deadline, not
 * a render-time clock side effect; no read is cancelled or cached. */
export function startInitialRender<T>(load: (deadline: number) => Promise<T>) {
  const deadline = performance.now() + SCE_INITIAL_RENDER_BUDGET_MS;
  return { view: load(deadline), deadline };
}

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
