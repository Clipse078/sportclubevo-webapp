// Explicit, bounded client orchestration of the existing independently-authorized
// document move API. No background requests, retries, grants or storage operations.
export const WORKSPACE_BATCH_MOVE_LIMIT = 10;
const REQUEST_TIMEOUT_MS = 15_000;

export type WorkspaceBatchMoveDocument = { id: string; folderId: string | null; canEditDocument?: boolean };
export type WorkspaceBatchMovePlan = { documentIds: readonly string[]; sourceFolderId: string | null; destinationFolderId: string };
export type WorkspaceBatchMovePreview =
  | { allowed: true; reductionCount: number }
  | { allowed: false; reason: "denied" | "unavailable" };
export type WorkspaceBatchMoveResult = {
  moved: string[];
  rejected: string | null;
  unconfirmed: string | null;
  notAttempted: string[];
};

type RequestMove = (input: string, init: RequestInit) => Promise<Response>;

export function createWorkspaceBatchMovePlan(documents: readonly WorkspaceBatchMoveDocument[], destinationFolderId: string): WorkspaceBatchMovePlan | null {
  if (documents.length < 2 || documents.length > WORKSPACE_BATCH_MOVE_LIMIT || !destinationFolderId.trim() || destinationFolderId.trim() !== destinationFolderId) return null;
  const sourceFolderId = documents[0]!.folderId;
  if ((sourceFolderId !== null && (typeof sourceFolderId !== "string" || !sourceFolderId.trim() || sourceFolderId.trim() !== sourceFolderId)) ||
      destinationFolderId === sourceFolderId || documents.some(document => !document.id.trim() || document.id.trim() !== document.id || document.canEditDocument !== true || document.folderId !== sourceFolderId)) return null;
  const documentIds = documents.map(document => document.id);
  if (new Set(documentIds).size !== documentIds.length) return null;
  return { documentIds, sourceFolderId, destinationFolderId };
}

function validPlan(plan: WorkspaceBatchMovePlan): boolean {
  return createWorkspaceBatchMovePlan(plan.documentIds.map(id => ({ id, folderId: plan.sourceFolderId, canEditDocument: true })), plan.destinationFolderId) !== null;
}

function requestOptions(plan: WorkspaceBatchMovePlan, signal: AbortSignal): RequestInit {
  return { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ folderId: plan.destinationFolderId, expectedSourceFolderId: plan.sourceFolderId }), cache: "no-store", signal };
}

async function requestMove(path: string, plan: WorkspaceBatchMovePlan, request: RequestMove, signal: AbortSignal) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal.aborted) abort();
  else signal.addEventListener("abort", abort, { once: true });
  const timeout = setTimeout(abort, REQUEST_TIMEOUT_MS);
  try {
    const response = await request(path, requestOptions(plan, controller.signal));
    const body = response.ok ? await response.json() : null;
    return { ok: response.ok, status: response.status, body };
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", abort);
  }
}

export async function previewWorkspaceBatchMove(plan: WorkspaceBatchMovePlan, request: RequestMove, signal: AbortSignal): Promise<WorkspaceBatchMovePreview> {
  if (!validPlan(plan)) return { allowed: false, reason: "denied" };
  let reductionCount = 0;
  for (const id of plan.documentIds) {
    if (signal.aborted) return { allowed: false, reason: "unavailable" };
    try {
      const response = await requestMove(`/api/workspace/documents/${encodeURIComponent(id)}/move-impact`, plan, request, signal);
      if (signal.aborted) return { allowed: false, reason: "unavailable" };
      if (!response.ok) return { allowed: false, reason: response.status >= 400 && response.status < 500 ? "denied" : "unavailable" };
      const body = response.body;
      if (body?.allowed !== true) return { allowed: false, reason: "denied" };
      const impact = body.impact;
      if (impact?.documentId !== id || impact?.newFolderId !== plan.destinationFolderId) return { allowed: false, reason: "unavailable" };
      if (impact.outcome === "ALLOWED_ACCESS_REDUCTION") reductionCount++;
      else if (impact.outcome !== "ALLOWED_NO_ACCESS_CHANGE") return { allowed: false, reason: "denied" };
    } catch {
      return { allowed: false, reason: "unavailable" };
    }
  }
  return { allowed: true, reductionCount };
}

// This is intentionally not an atomic batch. Each existing move endpoint independently
// enforces current permissions, lifecycle, destination, name conflicts and audit writes.
// Stop on the first rejected/ambiguous response; never automatically retry a mutation.
export async function executeWorkspaceBatchMove(plan: WorkspaceBatchMovePlan, request: RequestMove, signal: AbortSignal, onProgress?: (count: number) => void): Promise<WorkspaceBatchMoveResult> {
  const result: WorkspaceBatchMoveResult = { moved: [], rejected: null, unconfirmed: null, notAttempted: [...plan.documentIds] };
  if (!validPlan(plan)) return result;
  for (const id of plan.documentIds) {
    if (signal.aborted) break;
    result.notAttempted.shift();
    try {
      const response = await requestMove(`/api/workspace/documents/${encodeURIComponent(id)}/move`, plan, request, signal);
      if (!response.ok) {
        if ([400, 401, 403, 404, 409].includes(response.status)) result.rejected = id;
        else result.unconfirmed = id;
        break;
      }
      const body = response.body;
      if (body?.success !== true || body?.document?.documentId !== id || body?.document?.folderId !== plan.destinationFolderId) {
        result.unconfirmed = id;
        break;
      }
    } catch {
      result.unconfirmed = id;
      break;
    }
    result.moved.push(id);
    onProgress?.(result.moved.length);
  }
  return result;
}
