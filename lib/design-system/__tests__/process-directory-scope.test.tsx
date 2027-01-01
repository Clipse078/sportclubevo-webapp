// @vitest-environment node
import type { ComponentProps, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  actor: vi.fn(),
  findMany: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  notFound: () => { throw new Error("Not found"); },
  redirect: (url: string) => { throw new Error(`Redirect ${url}`); },
}));
vi.mock("next/link", () => ({
  default: (props: ComponentProps<"a"> & { prefetch?: boolean }) => {
    const link = { ...props };
    delete link.prefetch;
    return <a {...link} />;
  },
}));
vi.mock("@prisma/client", () => ({
  VisibilityScope: { ORGANISATION: "ORGANISATION", RESTRICTED: "RESTRICTED", PRIVATE: "PRIVATE" },
}));
vi.mock("@/lib/auth/get-request-auth-session", () => ({ getRequestAuthSession: mocks.session }));
vi.mock("@/lib/visibility/get-actor-context", () => ({ getActorContext: mocks.actor }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { clubDevelopmentProcess: { findMany: mocks.findMany } } }));
vi.mock("@/components/ui/page", () => ({ PageShell: ({ children }: { children: ReactNode }) => <main>{children}</main> }));
vi.mock("@/components/ui/patterns", () => ({
  ListPagePattern: ({ headerActions, isEmpty, emptyDescription, children }: {
    headerActions?: ReactNode; isEmpty: boolean; emptyDescription: string; children: ReactNode;
  }) => <>{headerActions}{isEmpty ? emptyDescription : children}</>,
  FormPagePattern: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/sce/club-development/ClubDevelopmentFormWorkflowShell", () => ({
  ClubDevelopmentFormWorkflowShell: ({ children }: { children: ReactNode }) => <>{children}</>,
}));
vi.mock("@/components/admin/club-development/ProcessForm", () => ({ default: () => <form aria-label="Prozess erstellen" /> }));
vi.mock("@/components/ui/Badge", () => ({ Badge: ({ children }: { children: ReactNode }) => <span>{children}</span> }));
vi.mock("@/components/shared/PersonAvatar", () => ({ PersonAvatar: () => null }));

import ProcessesPage from "@/app/(admin)/vereinsleitung/prozesse/page";
import NewProcessPage from "@/app/(admin)/vereinsleitung/prozesse/new/page";

const user = { id: "fixture-user", activeTenantId: "club-a" };
const actor = {
  userId: user.id, tenantId: user.activeTenantId, permissionKeys: ["initiatives.view"],
  roleKeys: [], orgUnitIds: [], targetGroupIds: [],
};
const publicProcess = {
  id: "p1", slug: "visible", title: "Vereinsregel", status: "ACTIVE", summary: "Synthetisch",
  owner: "Test Person", approvalRequired: false, approvalStatus: "NOT_REQUIRED",
  visibilityScope: "ORGANISATION", visibleRoleRefs: ["fixture-private-role"],
};
const restricted = {
  ...publicProcess, id: "p2", slug: "hidden", title: "Geschützter Prozess",
  visibilityScope: "RESTRICTED", visibleUserRefs: ["other-fixture-user"],
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.session.mockResolvedValue({ user });
  mocks.actor.mockResolvedValue(actor);
  mocks.findMany.mockResolvedValue([publicProcess, restricted]);
});

describe("process directory access", () => {
  it("keeps authorized titles visible and hides writes and restricted records for a reader", async () => {
    const view = await ProcessesPage();
    const markup = renderToStaticMarkup(view);
    expect(markup).toContain("/vereinsleitung/prozesse/visible");
    expect(markup).not.toContain("process-create-link");
    expect(markup).not.toContain("/edit");
    expect(markup).not.toContain(restricted.title);
    expect(mocks.actor).toHaveBeenCalledWith(user, "club-a");
    expect(mocks.findMany).toHaveBeenCalledOnce();
    expect(mocks.findMany.mock.calls[0]?.[0].where).toMatchObject({ tenantId: "club-a" });
  });

  it("projects only display data into the client list", async () => {
    const view = await ProcessesPage();
    expect(view.props.children.props.children.props.processes).toEqual([
      {
        id: "p1", slug: "visible", title: "Vereinsregel", status: "ACTIVE", summary: "Synthetisch",
        owner: "Test Person", approvalRequired: false, approvalStatus: "NOT_REQUIRED",
        visibilityScope: "ORGANISATION",
      },
    ]);
  });

  it("exposes create and edit to the existing manager and leaves restricted visibility intact", async () => {
    mocks.actor.mockResolvedValue({ ...actor, permissionKeys: ["initiatives.manage"] });
    const markup = renderToStaticMarkup(await ProcessesPage());
    expect(markup).toContain("process-create-link");
    expect(markup).toContain("/vereinsleitung/prozesse/visible/edit");
    expect(markup).not.toContain(restricted.title);
    expect(renderToStaticMarkup(await NewProcessPage())).toContain("Prozess erstellen");
  });

  it("keeps the empty state read-only and rejects direct entry to the form", async () => {
    mocks.findMany.mockResolvedValue([]);
    expect(renderToStaticMarkup(await ProcessesPage())).toContain("Für dich sind noch keine Prozesse sichtbar.");
    await expect(NewProcessPage()).rejects.toThrow("Not found");
  });

  it.each([
    { ...actor, permissionKeys: [] },
    { ...actor, tenantId: "another-club", permissionKeys: ["initiatives.manage"] },
  ])("rejects a revoked or mismatched actor before the data read", async (deniedActor) => {
    mocks.actor.mockResolvedValue(deniedActor);
    await expect(ProcessesPage()).rejects.toThrow("Not found");
    await expect(NewProcessPage()).rejects.toThrow("Not found");
    expect(mocks.findMany).not.toHaveBeenCalled();
  });

  it("redirects anonymous visitors and rejects a missing active tenant before resolving permissions", async () => {
    mocks.session.mockResolvedValue(null);
    await expect(ProcessesPage()).rejects.toThrow("Redirect /login");
    await expect(NewProcessPage()).rejects.toThrow("Redirect /login");
    mocks.session.mockResolvedValue({ user: { id: user.id } });
    await expect(ProcessesPage()).rejects.toThrow("Not found");
    await expect(NewProcessPage()).rejects.toThrow("Not found");
    expect(mocks.actor).not.toHaveBeenCalled();
    expect(mocks.findMany).not.toHaveBeenCalled();
  });
});
