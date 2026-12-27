import { describe, it, expect } from "vitest";
import {
  NAV_SECTIONS,
  getVisibleNavSections,
} from "@/lib/nav/nav-config";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { COMMUNICATION_HUB_ROUTE_PERMISSIONS } from "@/lib/communication/hub-access";
import { TENANT_ADMINISTRATION_PERMISSIONS } from "@/lib/permissions/tenant-administration";

// ── Helpers ───────────────────────────────────────────────────────────────────

function flatItems(sections: ReturnType<typeof getVisibleNavSections>) {
  return sections.flatMap((s) =>
    s.items.flatMap((item) => [
      { key: item.key, label: item.label, href: item.href },
      ...(item.children ?? []).map((c) => ({
        key: c.key,
        label: c.label,
        href: c.href,
      })),
    ]),
  );
}

function findSection(label: string) {
  return NAV_SECTIONS.find((s) => s.sectionLabel === label);
}

function findItemByKey(
  sections: ReturnType<typeof getVisibleNavSections>,
  key: string,
) {
  for (const section of sections) {
    for (const item of section.items) {
      if (item.key === key) return item;
      const child = item.children?.find((c) => c.key === key);
      if (child) return child;
    }
  }
  return null;
}

// ── Static structure tests ────────────────────────────────────────────────────

describe("NAV_SECTIONS static structure", () => {
  it("Planung section contains Wochenplaner first, then Trainings, Spiele, Turniere, Veranstaltungen", () => {
    const tagesbetrieb = findSection("Tagesbetrieb");
    expect(tagesbetrieb).toBeDefined();

    const planung = tagesbetrieb!.items.find((i) => i.key === "planung");
    expect(planung).toBeDefined();
    expect(planung?.href).toBe("/dashboard/planner/week");

    const childKeys = planung!.children?.map((c) => c.key) ?? [];
    expect(childKeys).toEqual([
      "wochenplanner",
      "vereinsprogramm",
      "trainingcenter",
      "matchcenter",
      "tournamentcenter",
      "veranstaltungen",
    ]);
  });

  it("Spiele is nested under Planung, labelled 'Spiele', pointing to /dashboard/matchcenter", () => {
    const tagesbetrieb = findSection("Tagesbetrieb");
    const planung = tagesbetrieb!.items.find((i) => i.key === "planung");
    const matchcenter = planung!.children?.find((c) => c.key === "matchcenter");
    expect(matchcenter).toBeDefined();
    expect(matchcenter?.label).toBe("Spiele");
    expect(matchcenter?.href).toBe("/dashboard/matchcenter");
  });

  it("MatchCenter is no longer a standalone top-level entry", () => {
    const topLevelMatchcenter = NAV_SECTIONS.flatMap((s) => s.items).find(
      (i) => i.key === "matchcenter",
    );
    expect(topLevelMatchcenter).toBeUndefined();
  });

  it("Wochenplaner points to /dashboard/planner/week", () => {
    const tagesbetrieb = findSection("Tagesbetrieb");
    const planung = tagesbetrieb!.items.find((i) => i.key === "planung");
    const wochenplanner = planung!.children?.find((c) => c.key === "wochenplanner");
    expect(wochenplanner?.href).toBe("/dashboard/planner/week");
    expect(wochenplanner?.label).toBe("Wochenplaner");
  });

  it("exposes Übersicht and Vorschau inside the Infoboard module", () => {
    const oeffentlich = findSection("Öffentliche Kanäle");
    const infoboard = oeffentlich!.items.find((item) => item.key === "infoboard");
    expect(infoboard?.children).toEqual([
      expect.objectContaining({
        key: "infoboard-overview",
        label: "Übersicht",
        href: "/dashboard/infoboard",
        matchExact: true,
      }),
      expect.objectContaining({
        key: "infoboard-preview",
        label: "Vorschau",
        href: "/dashboard/infoboard/preview",
      }),
    ]);
  });

  it("Turniere points to /dashboard/tournamentcenter", () => {
    const tagesbetrieb = findSection("Tagesbetrieb");
    const planung = tagesbetrieb!.items.find((i) => i.key === "planung");
    const tournamentcenter = planung!.children?.find((c) => c.key === "tournamentcenter");
    expect(tournamentcenter?.href).toBe("/dashboard/tournamentcenter");
    expect(tournamentcenter?.label).toBe("Turniere");
  });

  it("Anlagen does not appear under Planung", () => {
    const tagesbetrieb = findSection("Tagesbetrieb");
    const planung = tagesbetrieb!.items.find((i) => i.key === "planung");
    const childKeys = planung!.children?.map((c) => c.key) ?? [];
    expect(childKeys).not.toContain("anlagen");
  });

  it("Planung has no Saisons child", () => {
    const tagesbetrieb = findSection("Tagesbetrieb");
    const planung = tagesbetrieb!.items.find((i) => i.key === "planung");
    const childKeys = planung!.children?.map((c) => c.key) ?? [];
    expect(childKeys).not.toContain("saisons");
  });

  it("Planung has no Saisonplanung child", () => {
    const tagesbetrieb = findSection("Tagesbetrieb");
    const planung = tagesbetrieb!.items.find((i) => i.key === "planung");
    const childKeys = planung!.children?.map((c) => c.key) ?? [];
    expect(childKeys).not.toContain("saisonplanung");
  });

  it("Planung has no Feld & Ressourcen child", () => {
    const tagesbetrieb = findSection("Tagesbetrieb");
    const planung = tagesbetrieb!.items.find((i) => i.key === "planung");
    const childLabels = planung!.children?.map((c) => c.label) ?? [];
    expect(childLabels).not.toContain("Feld & Ressourcen");
  });

  it("Trainings points to /dashboard/training", () => {
    const tagesbetrieb = findSection("Tagesbetrieb");
    const planung = tagesbetrieb!.items.find((i) => i.key === "planung");
    const trainingcenter = planung!.children?.find(
      (c) => c.key === "trainingcenter",
    );
    expect(trainingcenter?.label).toBe("Trainings");
    expect(trainingcenter?.href).toBe("/dashboard/training");
  });

  it("Veranstaltungen points to /dashboard/veranstaltungen", () => {
    const tagesbetrieb = findSection("Tagesbetrieb");
    const planung = tagesbetrieb!.items.find((i) => i.key === "planung");
    const veranstaltungen = planung!.children?.find(
      (c) => c.key === "veranstaltungen",
    );
    expect(veranstaltungen?.href).toBe("/dashboard/veranstaltungen");
  });

  it("Anlagen & Ressourcen appears under Administration pointing to /dashboard/admin/facilities", () => {
    const system = findSection("System");
    const admin = system!.items.find((i) => i.key === "administration");
    const facilities = admin!.children?.find((c) => c.key === "admin-facilities");
    expect(facilities?.href).toBe("/dashboard/admin/facilities");
    expect(facilities?.label).toBe("Anlagen & Ressourcen");
  });

  it("Saisons appears under Administration as admin-seasons", () => {
    const system = findSection("System");
    expect(system).toBeDefined();

    const admin = system!.items.find((i) => i.key === "administration");
    expect(admin).toBeDefined();

    const saisons = admin!.children?.find((c) => c.key === "admin-seasons");
    expect(saisons).toBeDefined();
    expect(saisons?.label).toBe("Saisons");
    expect(saisons?.href).toBe("/dashboard/seasons");
  });

  it("Organisationseinheiten is a direct Verein entry without nested Organisation submenu", () => {
    const tagesbetrieb = findSection("Tagesbetrieb");
    const organisation = tagesbetrieb!.items.find((i) => i.key === "organisation");
    expect(organisation?.label).toBe("Organisationseinheiten");
    expect(organisation?.href).toBe("/dashboard/org-units");
    expect(organisation?.children ?? []).toEqual([]);
  });

  it("Teams and Personen are canonical top-level Verein entries (not under Organisation)", () => {
    const tagesbetrieb = findSection("Tagesbetrieb");
    const keys = tagesbetrieb!.items.map((item) => item.key);
    expect(keys).toContain("teams");
    expect(keys).toContain("personen");
    const organisation = tagesbetrieb!.items.find((i) => i.key === "organisation");
    expect(organisation?.children?.map((c) => c.key) ?? []).not.toContain("teams");
    expect(organisation?.children?.map((c) => c.key) ?? []).not.toContain("personen");
  });

  it("Administration lists Rollen & Berechtigungen, Saisons, Anlagen & Ressourcen first", () => {
    const system = findSection("System");
    const admin = system!.items.find((i) => i.key === "administration");
    const childKeys = admin!.children?.map((c) => c.key) ?? [];
    expect(childKeys.slice(0, 3)).toEqual([
      "admin-tenant-roles",
      "admin-seasons",
      "admin-facilities",
    ]);
  });

  it("exposes Kommunikation as a first-class module with the canonical sender child", () => {
    const tagesbetrieb = findSection("Tagesbetrieb");
    const communication = tagesbetrieb!.items.find((i) => i.key === "communication");

    expect(tagesbetrieb!.items.map((item) => item.key)).toEqual([
      "dashboard",
      "planung",
      "organisation",
      "teams",
      "personen",
      "mitglieder",
      "datenschutz",
      "anmeldungen",
      "aufgaben",
      "helfereinsaetze",
      "communication",
    ]);
    expect(communication?.label).toBe("Kommunikation");
    expect(communication?.href).toBe("/dashboard/communication");
    expect(communication?.permissionKeys).toEqual(COMMUNICATION_HUB_ROUTE_PERMISSIONS);
    expect(communication?.children).toEqual([
      expect.objectContaining({
        key: "communication-overview",
        label: "Übersicht",
        href: "/dashboard/communication",
        matchExact: true,
      }),
      expect.objectContaining({
        key: "communication-mitteilungen",
        label: "Mitteilungen",
        href: "/dashboard/communication/mitteilungen",
        permissionKeys: [
          PERMISSIONS.COMMUNICATION_CLUB_VIEW,
          PERMISSIONS.COMMUNICATION_CLUB_SEND,
        ],
      }),
      expect.objectContaining({
        key: "communication-kampagnen",
        label: "Kampagnen",
        href: "/dashboard/communication/kampagnen",
        permissionKeys: [
          PERMISSIONS.COMMUNICATION_CLUB_VIEW,
          PERMISSIONS.COMMUNICATION_CLUB_SEND,
        ],
      }),
      expect.objectContaining({
        key: "communication-zielgruppen",
        label: "Zielgruppen",
        href: "/dashboard/communication/zielgruppen",
        permissionKeys: [
          PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_VIEW,
          PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_MANAGE,
        ],
      }),
    ]);
    expect(
      communication?.children?.some((child) => child.key === "communication-email-sender"),
    ).toBe(false);

    const system = findSection("System");
    const administration = system!.items.find((i) => i.key === "administration");
    expect(administration?.children?.some((child) => child.key === "admin-communications")).toBe(
      false,
    );
    const systemKeys = system!.items.map((item) => item.key);
    expect(systemKeys).toEqual(
      expect.arrayContaining([
        "provider-mapping",
        "communication-email-sender",
        "vereine",
        "competitions",
        "administration",
      ]),
    );
  });

  it("exposes Sponsoring as a permission-gated Führung future module", () => {
    const fuehrung = findSection("Führung");
    const sponsoring = fuehrung!.items.find((i) => i.key === "sponsoring");

    expect(fuehrung!.items.map((item) => item.key)).toEqual([
      "trainer-staff",
      "club-entwicklung",
      "club-entwicklung-sitzungen",
      "anliegen-meldungen",
      "material",
      "finanzen",
      "sponsoring",
    ]);

    const clubDev = fuehrung!.items.find((i) => i.key === "club-entwicklung");
    expect(clubDev?.label).toBe("Vereinsentwicklung");
    expect(clubDev?.children).toBeUndefined();
    expect(clubDev?.href).toBe("/vereinsleitung/club-entwicklung");
    expect(fuehrung!.items.find(i=>i.key==="club-entwicklung-sitzungen")).toEqual(expect.objectContaining({
      label:"Sitzungen",href:"/vereinsleitung/meetings",requiresVereinsleitungMembership:true,
      permissionKeys:[PERMISSIONS.MEETINGS_VIEW,PERMISSIONS.MEETINGS_MANAGE],
    }));
    expect(sponsoring).toEqual(expect.objectContaining({
      label: "Sponsoring",
      href: "/dashboard/sponsoring",
      permissionKeys: [PERMISSIONS.SPONSORING_VIEW, PERMISSIONS.SPONSORING_MANAGE],
    }));

    const finanzen = fuehrung!.items.find((i) => i.key === "finanzen");
    expect(finanzen).toEqual(
      expect.objectContaining({
        label: "Finanzen",
        href: "/dashboard/finance",
        permissionKeys: [PERMISSIONS.FINANCE_VIEW],
      }),
    );
    expect(finanzen?.label).not.toContain("Partnerschaften");
  });
});

// ── Permission-based visibility ───────────────────────────────────────────────

describe("getVisibleNavSections permission filtering", () => {
  const allPermissions = Object.values(PERMISSIONS);

  it("admin sees Saisons under Administration (SEASONS_VIEW)", () => {
    const sections = getVisibleNavSections([
      ...TENANT_ADMINISTRATION_PERMISSIONS,
      PERMISSIONS.SEASONS_VIEW,
    ]);
    const item = findItemByKey(sections, "admin-seasons");
    expect(item).not.toBeNull();
  });

  it("admin sees Saisons under Administration (SEASONS_MANAGE)", () => {
    const sections = getVisibleNavSections([
      ...TENANT_ADMINISTRATION_PERMISSIONS,
      PERMISSIONS.SEASONS_MANAGE,
    ]);
    const item = findItemByKey(sections, "admin-seasons");
    expect(item).not.toBeNull();
  });

  it("user without season permissions does not see Saisons nav item", () => {
    const noSeasonPermissions = allPermissions.filter(
      (p) => p !== PERMISSIONS.SEASONS_VIEW && p !== PERMISSIONS.SEASONS_MANAGE,
    );
    const sections = getVisibleNavSections(noSeasonPermissions);
    const item = findItemByKey(sections, "admin-seasons");
    expect(item).toBeNull();
  });

  it("Saisonplanung is absent from all permission sets", () => {
    const sections = getVisibleNavSections(allPermissions);
    const flat = flatItems(sections);
    const saisonplanung = flat.find((i) => i.key === "saisonplanung");
    expect(saisonplanung).toBeUndefined();
  });

  it("training-view user sees TrainingCenter", () => {
    const sections = getVisibleNavSections([PERMISSIONS.TRAININGS_VIEW]);
    const item = findItemByKey(sections, "trainingcenter");
    expect(item).not.toBeNull();
  });

  it("events-view user sees Veranstaltungen", () => {
    const sections = getVisibleNavSections([PERMISSIONS.EVENTS_VIEW]);
    const item = findItemByKey(sections, "veranstaltungen");
    expect(item).not.toBeNull();
  });

  it("events-view user sees MatchCenter nested under Planung", () => {
    const sections = getVisibleNavSections([PERMISSIONS.EVENTS_VIEW]);
    const item = findItemByKey(sections, "matchcenter");
    expect(item).not.toBeNull();
    expect(item?.label).toBe("Spiele");
    expect(item?.href).toBe("/dashboard/matchcenter");
  });

  it("user without events permissions does not see MatchCenter", () => {
    const noEventsPermissions = allPermissions.filter(
      (p) => p !== PERMISSIONS.EVENTS_VIEW && p !== PERMISSIONS.EVENTS_MANAGE,
    );
    const sections = getVisibleNavSections(noEventsPermissions);
    const item = findItemByKey(sections, "matchcenter");
    expect(item).toBeNull();
  });

  it("facilities-view user sees Anlagen & Ressourcen under Administration", () => {
    const sections = getVisibleNavSections([
      ...TENANT_ADMINISTRATION_PERMISSIONS,
      PERMISSIONS.FACILITIES_VIEW,
    ]);
    const item = findItemByKey(sections, "admin-facilities");
    expect(item).not.toBeNull();
  });

  it("facilities-view user does not see Anlagen under Planung", () => {
    const sections = getVisibleNavSections([PERMISSIONS.FACILITIES_VIEW]);
    const item = findItemByKey(sections, "anlagen");
    expect(item).toBeNull();
  });

  it("user without training/events permissions does not see Planung section items", () => {
    const noSectionPermissions: typeof allPermissions = [
      PERMISSIONS.USERS_MANAGE,
    ];
    const sections = getVisibleNavSections(noSectionPermissions);
    const trainingcenter = findItemByKey(sections, "trainingcenter");
    const veranstaltungen = findItemByKey(sections, "veranstaltungen");
    expect(trainingcenter).toBeNull();
    expect(veranstaltungen).toBeNull();
  });

  it("Planung section is hidden entirely when user has no relevant permissions", () => {
    const sections = getVisibleNavSections([PERMISSIONS.USERS_MANAGE]);
    const planungItem = sections
      .flatMap((s) => s.items)
      .find((i) => i.key === "planung");
    expect(planungItem).toBeUndefined();
  });

  it("shows Kommunikation, its protected sender child, and Sponsoring to tenant Club Admins", () => {
    const tenantAdmin = getVisibleNavSections([
      PERMISSIONS.USERS_MANAGE_MEMBERSHIPS,
      PERMISSIONS.SPONSORING_MANAGE,
    ]);
    expect(findItemByKey(tenantAdmin, "communication")).not.toBeNull();
    expect(findItemByKey(tenantAdmin, "communication-email-sender")).not.toBeNull();
    expect(findItemByKey(tenantAdmin, "sponsoring")).not.toBeNull();

    const unauthorized = getVisibleNavSections([PERMISSIONS.USERS_VIEW]);
    expect(findItemByKey(unauthorized, "communication")).toBeNull();
    expect(findItemByKey(unauthorized, "communication-email-sender")).toBeNull();
    expect(findItemByKey(unauthorized, "sponsoring")).toBeNull();
  });

  it("does not expose tenant Kommunikation modules to platform users.manage in platform workspace", () => {
    const platformAdmin = getVisibleNavSections([PERMISSIONS.USERS_MANAGE], "platform");
    expect(findItemByKey(platformAdmin, "communication")).toBeNull();
    expect(findItemByKey(platformAdmin, "sponsoring")).toBeNull();
  });

  it("Veranstaltungen nav entry points to /dashboard/veranstaltungen with label Veranstaltungen", () => {
    const sections = getVisibleNavSections([PERMISSIONS.EVENTS_VIEW]);
    const flat = flatItems(sections);
    // CLUB-EVENTS-01: nav moved from /dashboard/events to the dedicated module
    const veranstaltungenEntry = flat.find(
      (i) => i.href === "/dashboard/veranstaltungen",
    );
    expect(veranstaltungenEntry?.label).toBe("Veranstaltungen");
    // Ensure old generic-hub label is not present as a nav item
    const oldEntry = flat.find((i) => i.label === "Events");
    expect(oldEntry).toBeUndefined();
  });

  it("Saisons child under Planung is absent even with full permissions", () => {
    const sections = getVisibleNavSections(allPermissions);
    const planungSection = sections
      .flatMap((s) => s.items)
      .find((i) => i.key === "planung");
    const planungChildKeys =
      planungSection?.children?.map((c) => c.key) ?? [];
    expect(planungChildKeys).not.toContain("saisons");
  });

  it("allocation route /dashboard/training/series/:id/allocations prefix is reachable via TrainingCenter", () => {
    // Confirm the trainingcenter entry exists so the allocations route is discoverable
    const sections = getVisibleNavSections([PERMISSIONS.TRAININGS_VIEW]);
    const item = findItemByKey(sections, "trainingcenter");
    expect(item?.href).toBe("/dashboard/training");
  });
});

// ── Route deduplication ───────────────────────────────────────────────────────

describe("route deduplication", () => {
  it("facilities route /dashboard/admin/facilities appears only under Administration, not under Planung", () => {
    const tagesbetrieb = findSection("Tagesbetrieb");
    const planung = tagesbetrieb!.items.find((i) => i.key === "planung");
    const planungFacilities = planung!.children?.filter(
      (c) => c.href === "/dashboard/admin/facilities",
    ) ?? [];
    expect(planungFacilities).toHaveLength(0);

    const system = findSection("System");
    const admin = system!.items.find((i) => i.key === "administration");
    const adminFacilities = admin!.children?.filter(
      (c) => c.href === "/dashboard/admin/facilities",
    ) ?? [];
    expect(adminFacilities).toHaveLength(1);
  });

  it("there is no legacy 'Wochenplanung' entry in any section — WEEKPLANNER-01B's 'Wochenplanner' (the canonical read-only aggregation) is the sole intentional exception", () => {
    const sections = getVisibleNavSections(Object.values(PERMISSIONS));
    const flat = flatItems(sections);
    const wochenplanEntries = flat.filter((i) => i.label.toLowerCase().includes("wochenplan"));
    expect(wochenplanEntries.map((i) => i.label)).toEqual(["Wochenplaner"]);
    expect(wochenplanEntries[0]?.href).toBe("/dashboard/planner/week");
  });

  it("there is no Ressourcenzuteilung entry in any section", () => {
    const sections = getVisibleNavSections(Object.values(PERMISSIONS));
    const flat = flatItems(sections);
    const ressourcen = flat.find((i) =>
      i.label.toLowerCase().includes("ressourcenzuteilung"),
    );
    expect(ressourcen).toBeUndefined();
  });

  it("Spiele and Turniere are listed under Planung (PLANNING-HUB-01)", () => {
    const sections = getVisibleNavSections(Object.values(PERMISSIONS));
    const flat = flatItems(sections);
    expect(flat.some((i) => i.label === "Spiele")).toBe(true);
    expect(flat.some((i) => i.label === "Turniere")).toBe(true);
  });
});

describe("communication overview access", () => {
  it.each([PERMISSIONS.COMMUNICATION_CLUB_VIEW, PERMISSIONS.COMMUNICATION_CLUB_SEND])(
    "keeps independently permitted lists and hub reachable for %s",
    (permission) => {
      const items = flatItems(getVisibleNavSections([permission]));
      expect(items.find((item) => item.key === "communication")?.href).toBe(
        "/dashboard/communication",
      );
      expect(items.some((item) => item.key === "communication-overview")).toBe(true);
      expect(items.some((item) => item.key === "communication-kampagnen")).toBe(true);
    },
  );

  it.each([PERMISSIONS.COMMUNICATION_TEMPLATES_VIEW, PERMISSIONS.COMMUNICATION_ZIELGRUPPEN_VIEW])(
    "makes the permitted workspace reachable for %s", permission => {
      const items = flatItems(getVisibleNavSections([permission]));
      expect(items.find(item => item.key === "communication")?.href).toBe("/dashboard/communication");
      expect(items.find(item => item.key === "communication-overview")?.href).toBe("/dashboard/communication");
      expect(items.some(item => item.key === "communication-kampagnen")).toBe(false);
    },
  );

  it("keeps the overview for inbox viewers", () => {
    const items = flatItems(getVisibleNavSections([PERMISSIONS.COMMUNICATION_INBOX_VIEW]));
    expect(items.find((item) => item.key === "communication-overview")?.href).toBe(
      "/dashboard/communication",
    );
  });
});

it("exposes Datenschutzerklärungen only with the existing consent/contact access gate",()=>{
 const core=[PERMISSIONS.USERS_MANAGE_MEMBERSHIPS,PERMISSIONS.PEOPLE_VIEW,PERMISSIONS.PEOPLE_CONTACT_VIEW];
 expect(findItemByKey(getVisibleNavSections(core),"datenschutz")).toBeNull();
 expect(findItemByKey(getVisibleNavSections([...core,PERMISSIONS.CONSENT_LINK_ISSUE]),"datenschutz")?.href).toBe("/dashboard/mitglieder?datenschutz=1");
 expect(findItemByKey(getVisibleNavSections([...core,PERMISSIONS.PEOPLE_MANAGE,PERMISSIONS.PEOPLE_CONTACT_MANAGE,PERMISSIONS.TEAMS_MANAGE]),"datenschutz")).not.toBeNull();
});
