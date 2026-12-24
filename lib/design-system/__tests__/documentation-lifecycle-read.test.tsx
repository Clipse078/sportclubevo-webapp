// @vitest-environment node
import type { ComponentProps, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const fixtures = vi.hoisted(() => ({
  access: vi.fn(),
  lookup: vi.fn(),
  write: vi.fn(() => { throw new Error("Unexpected mutation during list render"); }),
  actor: vi.fn(),
  archive: vi.fn(),
  trash: vi.fn(),
}));

vi.mock("next/navigation", () => ({ redirect: (url: string) => { throw new Error(`Redirect ${url}`); } }));
vi.mock("next/link", () => ({
  default: ({ prefetch, ...props }: ComponentProps<"a"> & { prefetch?: boolean }) =>
    <a data-prefetch={prefetch == null ? undefined : String(prefetch)} {...props} />,
}));
vi.mock("date-fns", () => ({ format: () => "24. Dez. 2026", isValid: () => true }));
vi.mock("date-fns/locale", () => ({ de: {} }));
vi.mock("@prisma/client", () => ({
  TenantDocumentationAccessLevel: {}, TenantDocumentationAccessSubjectType: {},
  TenantDocumentationResourceType: {}, TenantDocumentationDraftSaveStatus: {},
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: { tenantDocumentationSpace: { findFirst: fixtures.lookup }, $transaction: fixtures.write },
}));
vi.mock("@/lib/tenant-documentation/route-access", () => ({ resolveTenantDocumentationHubRouteAccess: fixtures.access }));
vi.mock("@/lib/tenant-documentation/authorization", () => ({ resolveTenantDocumentationActor: fixtures.actor }));
vi.mock("@/lib/tenant-documentation/page-access-service", () => ({}));
vi.mock("@/lib/tenant-documentation/page-visibility-service", () => ({}));
vi.mock("@/lib/tenant-documentation/publish-audience", () => ({}));
vi.mock("@/lib/tenant-documentation/page-lifecycle", () => ({}));
vi.mock("@/lib/tenant-documentation/yjs-document", () => ({}));
vi.mock("@/lib/tenant-documentation/page-lifecycle-service", () => ({
  listArchivedDocumentationPages: fixtures.archive, listTrashedDocumentationPages: fixtures.trash,
}));
vi.mock("@/lib/tenant-documentation/sce-tenant-documentation-handoff", () => ({
  tenantDocumentationPagePath: (id: string) => `/dashboard/dokumentation/p/${id}`,
}));
vi.mock("@/components/ui/page", () => ({ PageShell: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock("@/components/admin/tenant-documentation/TenantDocumentationWhiteSurface", () => ({
  TenantDocumentationWhiteSurface: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/admin/tenant-documentation/TenantDocumentationUnauthorizedState", () => ({
  TenantDocumentationUnauthorizedState: ({ reason }: { reason: string }) => <p>{reason}</p>,
}));
vi.mock("@/components/admin/tenant-documentation/TenantDocumentationArchivRestoreButton", () => ({
  TenantDocumentationArchivRestoreButton: ({ pageId, pageTitle, source = "archive" }: {
    pageId: string; pageTitle?: string; source?: string;
  }) => <button aria-label={`Wiederherstellen · ${pageTitle}`} data-page={pageId} data-source={source} />,
}));

import Archive from "@/app/(admin)/dashboard/dokumentation/archiv/page";
import Trash from "@/app/(admin)/dashboard/dokumentation/papierkorb/page";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const permissionKeys = [PERMISSIONS.TENANT_DOCUMENTATION_MANAGE];
const actor = { identity: { tenantId: "club-a", userId: "fixture-manager" }, permissionKeys };
const granted = { kind: "granted", tenantId: "club-a", actorUserId: "fixture-manager", permissionKeys };

beforeEach(() => {
  vi.clearAllMocks();
  fixtures.access.mockResolvedValue(granted);
  fixtures.lookup.mockResolvedValue({ id: "space-a" });
  fixtures.actor.mockResolvedValue(actor);
  fixtures.archive.mockResolvedValue([{
    id: "archived", title: "Archiviertes Beispiel", spaceTitle: "Vereinsleitung",
    archivedAt: "2026-12-24T07:00:00Z",
  }]);
  fixtures.trash.mockResolvedValue([{
    id: "trashed", title: "Gelöschtes Beispiel", spaceTitle: "Vereinsleitung",
    trashedAt: "2026-12-24T07:00:00Z",
  }]);
});

describe.each([
  { name: "archive", page: Archive, empty: "Keine archivierten Seiten.", title: "Archiviertes Beispiel", row: fixtures.archive },
  { name: "trash", page: Trash, empty: "Keine Seiten im Papierkorb.", title: "Gelöschtes Beispiel", row: fixtures.trash },
])("$name lifecycle list", ({ name, page, empty, title, row }) => {
  it("uses the authorized tenant for a read-only space lookup and the existing lifecycle service", async () => {
    const markup = renderToStaticMarkup(await page());
    expect(fixtures.lookup).toHaveBeenCalledWith({
      where: { tenantId: "club-a", slug: "vereinsleitung" }, select: { id: true },
    });
    expect(fixtures.actor).toHaveBeenCalledWith({
      tenantId: "club-a", userId: "fixture-manager", permissionKeys,
    });
    expect(row).toHaveBeenCalledWith(actor, "space-a");
    expect(markup).toContain(`Wiederherstellen · ${title}`);
    expect(markup).toContain(`data-source="${name}"`);
    expect(markup).toContain('data-prefetch="false"');
    expect(fixtures.write).not.toHaveBeenCalled();
  });

  it("renders a legitimate empty state without initialization when no space exists", async () => {
    fixtures.lookup.mockResolvedValue(null);
    expect(renderToStaticMarkup(await page())).toContain(empty);
    expect(fixtures.actor).not.toHaveBeenCalled();
    expect(row).not.toHaveBeenCalled();
    expect(fixtures.write).not.toHaveBeenCalled();
  });

  it("denies readers and redirects guests before looking up a space", async () => {
    fixtures.access.mockResolvedValue({ ...granted, permissionKeys: [PERMISSIONS.TENANT_DOCUMENTATION_VIEW] });
    expect(renderToStaticMarkup(await page())).toContain("forbidden");
    fixtures.access.mockResolvedValue({ kind: "unauthenticated" });
    await expect(page()).rejects.toThrow("Redirect /login");
    expect(fixtures.lookup).not.toHaveBeenCalled();
    expect(fixtures.write).not.toHaveBeenCalled();
  });
});
