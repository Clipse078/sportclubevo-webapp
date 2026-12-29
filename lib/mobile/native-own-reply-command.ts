import { replyActions } from "@/lib/participation/confirmed-own-response";
import { mobileReadRequestError, mobileReadResponse } from "./native-read-response";

const maxBodyBytes = 4096;
const safeId = /^[A-Za-z0-9_-]{1,128}$/;
const version = /^[a-f0-9]{64}$/;

export async function readOwnReplyCommand(request: Request) {
  const invalid = mobileReadRequestError(request);
  if (invalid) return invalid;
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(request.url).origin) return mobileReadResponse({ error: "FORBIDDEN" }, 403);
  if (request.headers.get("x-sce-mobile") !== "1" ||
      request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return mobileReadResponse({ error: "INVALID_REQUEST" }, 400);
  }
  if (!request.body || Number(request.headers.get("content-length")) > maxBodyBytes) {
    return mobileReadResponse({ error: "INVALID_REQUEST" }, 400);
  }
  const reader = request.body.getReader();
  let bytes = 0, text = "";
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let body: unknown;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBodyBytes) { await reader.cancel(); throw Error("Body too large"); }
      text += decoder.decode(value, { stream: true });
    }
    body = JSON.parse(text + decoder.decode());
  } catch {
    return mobileReadResponse({ error: "INVALID_REQUEST" }, 400);
  } finally { reader.releaseLock(); }
  if (!body || typeof body !== "object" || Array.isArray(body)) return mobileReadResponse({ error: "INVALID_REQUEST" }, 400);
  const raw = body as Record<string, unknown>;
  if (Object.keys(raw).some(key => !["id", "action", "version", "tenantId", "userId", "membership"].includes(key)) ||
      typeof raw.id !== "string" || typeof raw.version !== "string" || !version.test(raw.version) ||
      typeof raw.action !== "string" || !replyActions.includes(raw.action as typeof replyActions[number]) ||
      ![raw.tenantId, raw.userId, raw.membership].every(value => typeof value === "string" && safeId.test(value))) {
    return mobileReadResponse({ error: "INVALID_REQUEST" }, 400);
  }
  const [type, category, resourceId, teamSeasonId, ...extra] = raw.id.split(":");
  if (type !== "reply" || (category !== "event" && category !== "training") || !safeId.test(resourceId ?? "") ||
      !safeId.test(teamSeasonId ?? "") || extra.length) return mobileReadResponse({ error: "INVALID_REQUEST" }, 400);
  return { category, resourceId, teamSeasonId, version: raw.version, action: raw.action as typeof replyActions[number],
    tenantId: raw.tenantId, userId: raw.userId, membership: raw.membership } as const;
}
