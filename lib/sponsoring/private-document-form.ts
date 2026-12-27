import "server-only";

export const MAX_SPONSOR_PDF_BYTES = 3 * 1024 * 1024;
export const MAX_SPONSOR_FORM_BYTES = 3_200_000;

type FormResult =
  | { ok: true; data: FormData }
  | { ok: false; status: 400 | 413 };

/** Bound the actual request stream, not merely the caller-provided header.
 * Keep memory proportional to the maximum approved size, and parse multipart
 * fields only after the exact length is established. */
export async function readPrivateDocumentForm(request: Request): Promise<FormResult> {
  const rawLength = request.headers.get("content-length");
  if (!rawLength || !/^\d{1,7}$/.test(rawLength)) return { ok: false, status: 413 };
  const length = Number(rawLength);
  if (!Number.isSafeInteger(length) || length < 1 || length > MAX_SPONSOR_FORM_BYTES) {
    return { ok: false, status: 413 };
  }
  const contentType = request.headers.get("content-type") ?? "";
  if (!/^multipart\/form-data\s*;/i.test(contentType) || !request.body) return { ok: false, status: 400 };
  const bytes = new Uint8Array(length);
  const reader = request.body.getReader();
  let read = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value.byteLength > length - read) {
        // Do not await an untrusted source's cancellation handler.
        void reader.cancel().catch(() => undefined);
        return { ok: false, status: 413 };
      }
      bytes.set(value, read);
      read += value.byteLength;
    }
  } catch {
    return { ok: false, status: 400 };
  } finally {
    reader.releaseLock();
  }
  if (read !== length) return { ok: false, status: 400 };
  try {
    return { ok: true, data: await new Response(bytes, { headers: { "Content-Type": contentType } }).formData() };
  } catch {
    return { ok: false, status: 400 };
  }
}
