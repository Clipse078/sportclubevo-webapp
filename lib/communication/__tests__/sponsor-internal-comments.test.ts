/**
 * Sponsor organisation internal comment thread + mention eligibility.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { NotificationType } from "@prisma/client";

const mocks = vi.hoisted(() => ({
  registrationFindFirst: vi.fn(),
  sponsorOrganisationFindFirst: vi.fn(),
  tenantFindUnique: vi.fn(),
  communicationThreadFindFirst: vi.fn(),
  communicationThreadCreate: vi.fn(),
  tenantMembershipFindFirst: vi.fn(),
  tenantMembershipFindMany: vi.fn(),
  internalCommentCreate: vi.fn(),
  internalCommentFindMany: vi.fn(),
  userFindFirst: vi.fn(),
  userFindUnique: vi.fn(),
  getEffectivePermissions: vi.fn(),
  isPlatformSuperAdmin: vi.fn(),
  isTenantClubAdmin: vi.fn(),
  createNotification: vi.fn(),
  loadPrefs: vi.fn(),
  logAction: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    registration: { findFirst: mocks.registrationFindFirst },
    sponsorOrganisation: { findFirst: mocks.sponsorOrganisationFindFirst },
    tenant: { findUnique: mocks.tenantFindUnique },
    communicationThread: {
      findFirst: mocks.communicationThreadFindFirst,
      create: mocks.communicationThreadCreate,
    },
    tenantMembership: {
      findFirst: mocks.tenantMembershipFindFirst,
      findMany: mocks.tenantMembershipFindMany,
    },
    internalComment: {
      create: mocks.internalCommentCreate,
      findMany: mocks.internalCommentFindMany,
    },
    user: {
      findFirst: mocks.userFindFirst,
      findUnique: mocks.userFindUnique,
    },
    $transaction: vi.fn(async (fn: (tx: object) => Promise<unknown>) => fn({})),
  },
}));

vi.mock("@/lib/tenants/require-tenant", () => ({
  requireTenant: vi.fn().mockResolvedValue({ id: "tenant-a", key: "fc-a" }),
}));

vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({
  createEffectivePermissionResolver: () => ({
    getEffectivePermissions: mocks.getEffectivePermissions,
  }),
}));

vi.mock("@/lib/teams/team-document-auth", () => ({
  isPlatformSuperAdmin: mocks.isPlatformSuperAdmin,
  isTenantClubAdmin: mocks.isTenantClubAdmin,
}));

vi.mock("@/lib/audit/log-action", () => ({ logAction: mocks.logAction }));

vi.mock("@/lib/notifications/preference-service", () => ({
  loadEffectivePreferencesForUsers: mocks.loadPrefs,
}));

vi.mock("@/lib/notifications/notification-service", () => ({
  createNotificationIdempotent: mocks.createNotification,
}));

import { resolveCommunicationTargetForTenant } from "@/lib/communication/target-resolver";
import { getOrCreateCommunicationThreadForTarget } from "@/lib/communication/thread-service";
import { createInternalComment, listInternalComments } from "@/lib/communication/comment-service";
import {
  assertSponsorEligibleMentionUserIds,
  canUserViewSponsorInternalComments,
} from "@/lib/communication/sponsor-internal-comment-mentions";
import { internalCommentTargetHref } from "@/lib/notifications/deduplication";
const TENANT_A = "tenant-a";
const TENANT_KEY = "fc-a";
const ORG_A = "sponsor-org-a";
const ORG_B = "sponsor-org-b";
const USER_MANAGER = "user-manager";
const USER_VIEWER = "user-viewer";
const USER_OUTSIDER = "user-outsider";

describe("sponsor internal comments", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isPlatformSuperAdmin.mockResolvedValue(false);
    mocks.isTenantClubAdmin.mockResolvedValue(false);
    mocks.tenantMembershipFindFirst.mockResolvedValue({ id: "m1" });
    mocks.tenantFindUnique.mockResolvedValue({ id: TENANT_A, key: TENANT_KEY });
    mocks.loadPrefs.mockResolvedValue(
      new Map([[USER_VIEWER, { inAppEnabled: true, emailEnabled: false, pushEnabled: false }]]),
    );
    mocks.createNotification.mockResolvedValue({ kind: "CREATED", notificationId: "n1" });
  });

  it("resolves sponsor organisation target within tenant", async () => {
    mocks.sponsorOrganisationFindFirst.mockResolvedValue({ id: ORG_A, name: "ACME" });
    const resolved = await resolveCommunicationTargetForTenant({
      tenantId: TENANT_A,
      targetType: "SPONSOR_ORGANISATION",
      targetId: ORG_A,
    });
    expect(resolved.targetId).toBe(ORG_A);
    expect(resolved.label).toBe("ACME");
  });

  it("denies cross-tenant sponsor target resolution", async () => {
    mocks.sponsorOrganisationFindFirst.mockResolvedValue(null);
    await expect(
      resolveCommunicationTargetForTenant({
        tenantId: TENANT_A,
        targetType: "SPONSOR_ORGANISATION",
        targetId: ORG_B,
      }),
    ).rejects.toMatchObject({ code: "TARGET_NOT_FOUND" });
  });

  it("creates thread and comment for sponsor organisation", async () => {
    mocks.sponsorOrganisationFindFirst.mockResolvedValue({ id: ORG_A, name: "ACME" });
    const threadRecord = {
      id: "thread-a",
      tenantId: TENANT_A,
      targetType: "SPONSOR_ORGANISATION" as const,
      targetId: ORG_A,
      inboundReplyToken: "tok",
      createdByUserId: USER_MANAGER,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    mocks.communicationThreadFindFirst.mockImplementation(async ({ where }: { where: { id?: string } }) => {
      if (where.id === "thread-a") return threadRecord;
      return null;
    });
    mocks.communicationThreadCreate.mockResolvedValue({
      ...threadRecord,
    });
    mocks.internalCommentFindMany.mockResolvedValue([]);
    mocks.internalCommentCreate.mockResolvedValue({
      id: "comment-a",
      tenantId: TENANT_A,
      threadId: "thread-a",
      authorUserId: USER_MANAGER,
      body: "Hallo Team",
      deletedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      mentions: [],
    });
    mocks.getEffectivePermissions.mockResolvedValue({
      tenant: ["sponsoring.manage", "sponsoring.view"],
    });
    mocks.tenantMembershipFindMany.mockResolvedValue([{ userId: USER_VIEWER }]);

    await getOrCreateCommunicationThreadForTarget("fc-a", "SPONSOR_ORGANISATION", ORG_A, USER_MANAGER);

    const comment = await createInternalComment(
      TENANT_A,
      "thread-a",
      USER_MANAGER,
      "Hallo @Kollege",
      [USER_VIEWER],
    );

    expect(comment.id).toBe("comment-a");
    const comments = await listInternalComments(TENANT_A, "thread-a");
    expect(mocks.internalCommentFindMany).toHaveBeenCalled();
  });

  it("rejects sponsor mentions for users without sponsor access", async () => {
    mocks.getEffectivePermissions.mockResolvedValue({ tenant: [] });
    await expect(
      assertSponsorEligibleMentionUserIds({
        tenantId: TENANT_A,
        tenantKey: TENANT_KEY,
        mentionedUserIds: [USER_OUTSIDER],
      }),
    ).rejects.toMatchObject({ code: "MENTION_FORBIDDEN" });
  });

  it("allows sponsor mention for viewers with sponsoring.view", async () => {
    mocks.getEffectivePermissions.mockResolvedValue({ tenant: ["sponsoring.view"] });
    const ids = await assertSponsorEligibleMentionUserIds({
      tenantId: TENANT_A,
      tenantKey: TENANT_KEY,
      mentionedUserIds: [USER_VIEWER],
    });
    expect(ids).toEqual([USER_VIEWER]);
  });

  it("routes mention notifications to sponsor detail href", () => {
    expect(internalCommentTargetHref("SPONSOR_ORGANISATION", ORG_A)).toBe(
      `/dashboard/sponsoring/${ORG_A}`,
    );
  });

  it("regression: registration target resolver still works", async () => {
    mocks.registrationFindFirst.mockResolvedValue({
      id: "reg-1",
      firstName: "Max",
      lastName: "Muster",
      email: "max@example.com",
    });
    const resolved = await resolveCommunicationTargetForTenant({
      tenantId: TENANT_A,
      targetType: "REGISTRATION",
      targetId: "reg-1",
    });
    expect(resolved.targetType).toBe("REGISTRATION");
  });

  it("defaults INTERNAL_COMMENT_MENTION preferences are in-app only", async () => {
    const { getDefaultNotificationPreferences } = await import("@/lib/notifications/defaults");
    expect(getDefaultNotificationPreferences()[NotificationType.INTERNAL_COMMENT_MENTION]).toEqual({
      inAppEnabled: true,
      emailEnabled: false,
      pushEnabled: false,
    });
  });

  it("canUserViewSponsorInternalComments honors sponsoring.view", async () => {
    mocks.getEffectivePermissions.mockResolvedValue({ tenant: ["sponsoring.view"] });
    expect(
      await canUserViewSponsorInternalComments({
        tenantId: TENANT_A,
        tenantKey: TENANT_KEY,
        userId: USER_VIEWER,
      }),
    ).toBe(true);
  });
});