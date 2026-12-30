/** @vitest-environment jsdom */
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const mocks = vi.hoisted(() => ({
  access: vi.fn(), resolveActor: vi.fn(), defaultSpace: vi.fn(), tree: vi.fn(), spaces: vi.fn(), canInitializeExisting: vi.fn(),
  redirect: vi.fn((path: string) => { throw new Error(`REDIRECT:${path}`); }),
}));
vi.mock("@/lib/tenant-documentation/route-access", () => ({ resolveTenantDocumentationHubRouteAccess: mocks.access }));
vi.mock("@/lib/tenant-documentation/authorization", () => ({ resolveTenantDocumentationActor: mocks.resolveActor }));
vi.mock("@/lib/tenant-documentation/page-tree-service", () => ({
  findExistingDefaultSpace: mocks.defaultSpace, listAccessiblePageTree: mocks.tree, canInitializeExistingEmptySpace: mocks.canInitializeExisting,
  canInitializeDocumentation: (actor: { permissionKeys: string[] }) => actor.permissionKeys.includes("tenant_documentation.manage") && actor.permissionKeys.includes("tenant_documentation.edit") && actor.permissionKeys.includes("tenant_documentation.view"),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: {
  tenantDocumentationSpace: { findMany: mocks.spaces },
} }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/components/admin/knowledge/KnowledgeWorkspaceNav", () => ({ KnowledgeWorkspaceNav: async () => <nav>Wissen</nav> }));
vi.mock("@/components/admin/tenant-documentation/DocumentationInitialPageForm", () => ({ DocumentationInitialPageForm: () => <button>Erste Seite erstellen</button> }));

import TenantDocumentationHubPage from "../page";
const reader = [PERMISSIONS.TENANT_DOCUMENTATION_VIEW];
const manager = [...reader, PERMISSIONS.TENANT_DOCUMENTATION_MANAGE, PERMISSIONS.TENANT_DOCUMENTATION_EDIT];
function grant(permissionKeys: string[] = reader, actorUserId = "synthetic-user", sessionUserId = actorUserId) {
  mocks.access.mockResolvedValue({ kind: "granted", tenantId: "synthetic-tenant", actorUserId, permissionKeys, session: { user: { id: sessionUserId } } });
  mocks.resolveActor.mockResolvedValue({ identity: { tenantId: "synthetic-tenant", userId: actorUserId }, permissionKeys });
}
beforeEach(() => {
  vi.resetAllMocks();
  mocks.redirect.mockImplementation(path => { throw new Error(`REDIRECT:${path}`); });
  mocks.defaultSpace.mockResolvedValue({ id: "default" });
  mocks.tree.mockResolvedValue([]);
  mocks.spaces.mockResolvedValue([]);
  mocks.canInitializeExisting.mockResolvedValue(true);
});
afterEach(cleanup);

const node = (id: string, title: string, children: unknown[] = []) => ({id,title,children,canView:true});

describe("documentation landing", () => {
  it("renders denial without loading any space", async () => {
    mocks.access.mockResolvedValue({ kind: "forbidden" });
    render(await TenantDocumentationHubPage());
    expect(screen.getByTestId("tenant-documentation-unauthorized")).toHaveAttribute("data-reason", "forbidden");
    expect(mocks.defaultSpace).not.toHaveBeenCalled();
    expect(mocks.redirect).not.toHaveBeenCalled();
  });
  it("redirects unauthenticated access to login", async () => {
    mocks.access.mockResolvedValue({ kind: "unauthenticated" });
    await expect(TenantDocumentationHubPage()).rejects.toThrow("REDIRECT:/login");
    expect(mocks.defaultSpace).not.toHaveBeenCalled();
  });
  it("uses the canonical authorized tree for the default space", async () => {
    grant(); mocks.tree.mockResolvedValueOnce([node("visible", "Handbuch", [node("child", "Reglement")])]);
    render(await TenantDocumentationHubPage());
    expect(screen.getByRole("link", {name:"Handbuch"})).toHaveAttribute("href", "/dashboard/dokumentation/p/visible");
    expect(screen.getByRole("link", {name:/Reglement/})).toHaveAttribute("href", "/dashboard/dokumentation/p/child");
    fireEvent.change(screen.getByRole("searchbox"), {target:{value:"Reglement"}});
    expect(screen.queryByRole("link", {name:"Handbuch"})).toBeNull();
    expect(screen.queryByRole("button", {name:"Erste Seite erstellen"})).toBeNull();
    expect(mocks.defaultSpace).toHaveBeenCalledWith("synthetic-tenant");
    expect(mocks.resolveActor).toHaveBeenCalledWith({ tenantId: "synthetic-tenant", userId: "synthetic-user", permissionKeys: reader });
    expect(mocks.spaces).toHaveBeenCalled();
  });
  it("falls back to another accessible space without exposing hidden pages", async () => {
    grant(); mocks.spaces.mockResolvedValue([{ id: "restricted-space" }, { id: "open-space" }]);
    mocks.tree.mockResolvedValueOnce([]).mockResolvedValueOnce([]).mockResolvedValueOnce([node("visible-other", "Allowed handbook")]);
    render(await TenantDocumentationHubPage());
    expect(screen.getByRole("link",{name:"Allowed handbook"})).toHaveAttribute("href","/dashboard/dokumentation/p/visible-other");
    expect(screen.queryByText("restricted-space")).toBeNull();
    expect(mocks.spaces).toHaveBeenCalledWith(expect.objectContaining({ where: { tenantId: "synthetic-tenant", id: { not: "default" } } }));
  });
  it("shows a neutral empty state to a reader and performs no setup", async () => {
    grant(); mocks.defaultSpace.mockResolvedValue(null);
    render(await TenantDocumentationHubPage());
    expect(screen.getByText("Keine zugängliche Seite vorhanden.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Erste Seite erstellen" })).toBeNull();
    expect(mocks.canInitializeExisting).not.toHaveBeenCalled();
  });
  it("offers explicit setup only to a capable own-account manager", async () => {
    grant(manager); mocks.defaultSpace.mockResolvedValue(null);
    const ui = render(await TenantDocumentationHubPage());
    expect(screen.getByRole("button", { name: "Erste Seite erstellen" })).toBeInTheDocument();
    grant(manager, "effective", "actual");
    ui.rerender(await TenantDocumentationHubPage());
    expect(screen.queryByRole("button", { name: "Erste Seite erstellen" })).toBeNull();
  });
  it("never offers reinitialization of an existing nonempty or archived knowledge base", async () => {
    grant(manager); mocks.canInitializeExisting.mockResolvedValue(false);
    render(await TenantDocumentationHubPage());
    expect(mocks.canInitializeExisting).toHaveBeenCalledWith(expect.objectContaining({ identity: { tenantId: "synthetic-tenant", userId: "synthetic-user" } }), "default");
    expect(screen.queryByRole("button", { name: "Erste Seite erstellen" })).toBeNull();
  });
});

