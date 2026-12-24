// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import MitgliederPage from "@/app/(admin)/dashboard/mitglieder/page";

const db = vi.hoisted(() => ({
  count: vi.fn(), findMany: vi.fn(), access: vi.fn(), guard: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: {personMembership: db} }));
vi.mock("@/lib/permissions/require-any-permission", () => ({requireAnyPermission: db.guard}));
vi.mock("@/lib/permissions/resolve-request-any-permission", () => ({resolveRequestAnyPermission: db.access}));
vi.mock("@/lib/tenants/active-tenant", () => ({getActiveTenant: async () => ({ id:"club-a", name:"Test Club" })}));
vi.mock("@/lib/server/request-cache", () => ({getTenantClubCrestUrlCached: async () => null}));
vi.mock("@/components/ui/page", () => ({PageShell: ({children}: React.PropsWithChildren) => children}));
vi.mock("@/components/ui/patterns", () => ({ListPagePattern: ({children}: React.PropsWithChildren) => children}));

vi.mock("@/lib/people/member-import-access", () => ({importAccess: async () => false}));
vi.mock("@/lib/consent/campaign-review-access", () => ({canReviewConsentCampaign: async () => false, canSynchronizeConsentCsvRoutes: async () => false}));

beforeEach(() => vi.clearAllMocks());

it("does not load personal records without people permission", async () => {
  db.access.mockResolvedValue({kind:"forbidden"});
  render(await MitgliederPage({searchParams: Promise.resolve({})}));
  expect(db.guard).toHaveBeenCalledOnce();
  expect(db.count).not.toHaveBeenCalled();
  expect(db.findMany).not.toHaveBeenCalled();
  expect(screen.getByText(/Leserechte/)).toBeVisible();
});

it("scopes memberships and people, bounds pages and preserves search", async () => {
  db.access.mockResolvedValue({kind:"granted"});
  db.count.mockResolvedValue(31);
  db.findMany.mockResolvedValue([{id:"m", status:"ENDED", memberNumber:"42",membershipType:"ACTIVE_MEMBER",
    person:{id:"p",firstName:"Alex",lastName:"Meier",imageUrl:null}}]);
  render(await MitgliederPage({searchParams: Promise.resolve({page:"999",status:"ENDED",q:" Alex Meier "})}));
  const query = db.findMany.mock.calls[0][0];
  expect(query.where).toMatchObject({tenantId:"club-a",person:{tenantId:"club-a"},status:"ENDED"});
  expect(query.where.AND).toHaveLength(2);
  expect(db.count).toHaveBeenCalledWith({where:query.where});
  expect(query).toMatchObject({take:30,skip:30});
  expect(query.select).not.toHaveProperty("notes");
  expect(screen.getByRole("link",{name:/Alex Meier/})).toHaveAttribute("href","/dashboard/persons/p");
  expect(screen.getByText("Zurück")).toHaveAttribute("href","/dashboard/mitglieder?q=Alex+Meier&status=ENDED&page=1");
});

it("preserves membership type independently of status on the next page", async () => {
  db.access.mockResolvedValue({kind:"granted"});
  db.count.mockResolvedValue(65);
  db.findMany.mockResolvedValue(Array.from({ length: 30 }, (_, i) => ({
    id: "m" + i, status: "ACTIVE", membershipType: "PASSIVE_MEMBER", memberNumber: String(i),
    person: { id: "p" + i, firstName: "Test", lastName: "Person " + i, imageUrl: null },
  })));
  render(await MitgliederPage({searchParams:Promise.resolve({status:"ACTIVE",type:"PASSIVE_MEMBER"})}));
  expect(db.findMany.mock.calls[0][0].where).toMatchObject({
    tenantId:"club-a",status:"ACTIVE",membershipType:"PASSIVE_MEMBER"
  });
  expect(screen.getByLabelText("Mitgliedschaftsart")).toHaveValue("PASSIVE_MEMBER");
  expect(screen.getByText("Seite 1 von 3")).toBeVisible();
  expect(screen.getByText("Weiter")).toHaveAttribute("href","/dashboard/mitglieder?status=ACTIVE&type=PASSIVE_MEMBER&page=2");
});

it("distinguishes no matches from an empty club and lets the user clear filters", async () => {
  db.access.mockResolvedValue({kind:"granted"});
  db.count.mockResolvedValue(0);
  db.findMany.mockResolvedValue([]);
  render(await MitgliederPage({searchParams:Promise.resolve({type:"HONORARY_MEMBER"})}));
  expect(screen.getByRole("status")).toHaveTextContent("Keine passenden Mitgliedschaften");
  expect(screen.getByText("Filter zurücksetzen")).toHaveAttribute("href","/dashboard/mitglieder");
  expect(screen.queryByText(/CSV-Datei/)).toBeNull();
});

it("finds the displayed identity and projects only the membership term dates", async () => {
  db.access.mockResolvedValue({kind:"granted"});
  const startsAt = new Date("2024-07-01T00:00:00.000Z");
  const endsAt = new Date("2026-06-30T00:00:00.000Z");
  db.findMany.mockResolvedValue([{
    id: "former", status: "ENDED", memberNumber: null, membershipType: "OTHER", startsAt, endsAt,
    person: { id: "p", firstName: "Alexander", lastName: "Test", displayName: "A. Test", imageUrl: null },
  }]);
  render(await MitgliederPage({searchParams: Promise.resolve({ q: "A. Test" })}));
  const read = db.findMany.mock.calls[0][0];
  expect(read.where.AND[0].OR).toContainEqual({ person: { displayName: { contains: "A.", mode: "insensitive" } } });
  expect(read.select).toMatchObject({ startsAt: true, endsAt: true, person: { select: { displayName: true } } });
  expect(read.select.person.select).not.toHaveProperty("email");
  const row = screen.getByRole("link", { name: /A\. Test/ });
  const times = row.querySelectorAll("time");
  expect(times[0]).toHaveAttribute("datetime", startsAt.toISOString());
  expect(times[1]).toHaveAttribute("datetime", endsAt.toISOString());
  expect(row).toHaveTextContent("Beginn");
  expect(row).toHaveTextContent("Ende");
});
