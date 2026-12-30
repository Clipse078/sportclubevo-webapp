import { auth } from "@/auth";
import { isOwnAccountMembershipActive, ownAccountMembershipScope } from "@/lib/auth/active-tenant-membership";
import { prisma } from "@/lib/db/prisma";
import { buildTaskServiceContextForActor } from "@/lib/tasks/server-context";
import { TaskForbiddenError, TaskNotFoundError } from "@/lib/tasks/errors";
import { findTaskDocumentReferenceForDownload } from "@/lib/tasks/task-document-reference-service";
import { deliverCleanPrivateReference, privateReferenceUnavailable, validPrivateReferenceId } from "@/lib/workspace/reference/private-reference-download";

export const runtime = "nodejs";

type Params = { params: Promise<{ taskId: string }> };

export async function GET(request: Request, { params }: Params): Promise<Response> {
  const { taskId } = await params;
  const query = new URL(request.url).searchParams;
  const reference = query.get("reference");
  if (!validPrivateReferenceId(taskId) || query.size !== 1 || !validPrivateReferenceId(reference)) {
    return privateReferenceUnavailable(400);
  }
  try {
    const session = await auth();
    if (!session?.user) return privateReferenceUnavailable(401);
    const scope = ownAccountMembershipScope(session.user);
    if (!scope || !await isOwnAccountMembershipActive(prisma, scope)) return privateReferenceUnavailable(403);
    const ctx = await buildTaskServiceContextForActor(scope.userId, scope.tenantId, { includeReferenceCode: false });
    if (!ctx) return privateReferenceUnavailable(403);
    const version = await findTaskDocumentReferenceForDownload(ctx, taskId, reference);
    return await deliverCleanPrivateReference(scope, version);
  } catch (error) {
    return privateReferenceUnavailable(
      error instanceof TaskForbiddenError || error instanceof TaskNotFoundError ? 404 : 503,
    );
  }
}
