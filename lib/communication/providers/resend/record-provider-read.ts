import "server-only";

/** Bound a provider metadata lookup before any downstream state change.
 * Use only for reads. A delayed SDK response cannot be cancelled here,
 * but it must never resume the caller or authorize a write after timeout.
 * Byte downloads and message dispatch have their own independent budgets.
 */
export async function readRecordProviderEvidence<T>(lookup: Promise<T>): Promise<T> {
  const deadline = Date.now() + 15_000;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("Provider evidence timed out")), 15_000);
  });
  try {
    const result = await Promise.race([lookup, timeout]);
    if (Date.now() >= deadline) throw new Error("Provider evidence timed out");
    return result;
  } finally {
    clearTimeout(timer);
  }
}
