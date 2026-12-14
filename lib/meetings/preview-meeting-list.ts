import { prisma } from "@/lib/db/prisma";
import { tenantReader } from "@/lib/db/tenant-reader";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { MEETING_LIST_SELECT, type getMeetings } from "./queries";
import { sortMeetingsForList } from "./meeting-list-sort";

type List = Awaited<ReturnType<typeof getMeetings>>;

// Sufficient subset of resolveTenantPermissionKeys. Require one direct role
// granting both workspace and list access. All other cases use full resolution.
export const previewMeetingList = tenantReader<List>(async (tenantId, ids) => {
  const result = new Map<string, List>();
  const members = await prisma.tenantMembership.findMany({
    where: {
      tenantId, userId: { in: ids }, isActive: true, tenant: { status: "ACTIVE", key: { not: "" } },
      user: {
        isActive: true,
        userPermissionOverrides: { none: { tenantId } },
        userRoles: { some: {
          tenantId, orgUnitId: null, scopeMode: null,
          role: {
            tenantId, scope: "TENANT", isArchived: false, canAccessVereinsleitung: true,
            rolePermissions: { some: { permission: {
              scope: "TENANT", key: { in: [PERMISSIONS.MEETINGS_VIEW, PERMISSIONS.MEETINGS_MANAGE] },
            } } },
          },
        } },
      },
    },
    select: { userId: true },
  });
  if (!members.length) return result;
  const rows = await prisma.meeting.findMany({
    where: { tenantId, OR: [
      { visibilityScope: "ORGANISATION" },
      { visibilityScope: "RESTRICTED" },
      { visibilityScope: "PRIVATE", createdByUserId: { in: members.map(m => m.userId) } },
    ] },
    select: MEETING_LIST_SELECT,
    orderBy: { meetingDate: "desc" },
  });
  // Restricted visibility needs the complete actor, resolved in the original request.
  if (rows.some(row => row.visibilityScope === "RESTRICTED")) return result;
  const shared: List = [];
  for (const { userId } of members) result.set(userId, []);
  for (const row of rows) {
    if (row.visibilityScope === "ORGANISATION") shared.push(row);
    if (row.visibilityScope === "PRIVATE" && row.createdByUserId) {
      result.get(row.createdByUserId)?.push(row);
    }
  }
  const now = new Date();
  for (const [userId, owned] of result) {
    result.set(userId, sortMeetingsForList([...shared, ...owned], now));
  }
  return result;
});
