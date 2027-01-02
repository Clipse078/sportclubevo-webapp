/**
 * @vitest-environment jsdom
 *
 * R9 — Registrierungen operational inbox UX (presentation + filter contracts).
 */

import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import RegistrationInbox from "@/components/admin/registrations/RegistrationInbox";
import type { RegistrationListItem } from "@/lib/registrations/queries";

vi.mock("@/components/admin/registrations/RegistrationDetailDrawer", () => ({
  default: ({ registration, onClose }: { registration: RegistrationListItem; onClose: () => void }) => (
    <div data-testid="registration-drawer">
      <span>{registration.firstName}</span>
      <button type="button" onClick={onClose}>
        Schließen
      </button>
    </div>
  ),
}));

function mockRegistration(partial: Partial<RegistrationListItem> & Pick<RegistrationListItem, "id" | "firstName" | "lastName" | "email" | "status" | "type">): RegistrationListItem {
  return {
    submittedAt: new Date("2026-10-01T10:00:00.000Z"),
    updatedAt: new Date("2026-10-01T10:00:00.000Z"),
    payloadJson: {},
    personId: null,
    assignedToUserId: null,
    assignedToUser: null,
    targetGroup: null,
    duplicateIgnoredAt: null,
    tenant: { id: "t1", name: "FC Test", key: "fc-test" },
    ...partial,
  } as RegistrationListItem;
}

const FIXTURES: RegistrationListItem[] = [
  mockRegistration({
    id: "r-new",
    firstName: "Anna",
    lastName: "Neu",
    email: "anna@example.com",
    status: "NEW",
    type: "SPIELERANMELDUNG",
  }),
  mockRegistration({
    id: "r-assign",
    firstName: "Ben",
    lastName: "Zuweisen",
    email: "ben@example.com",
    status: "REVIEWING",
    type: "PROBETRAINING",
  }),
  mockRegistration({
    id: "r-dup",
    firstName: "Clara",
    lastName: "Duplikat",
    email: "clara@example.com",
    status: "NEW",
    type: "SPIELERANMELDUNG",
    payloadJson: { possibleDuplicate: true },
  }),
];

describe("RegistrationInbox R9 UX", () => {
  it("renders KPI summary counts and registration rows", () => {
    render(
      <RegistrationInbox
        tenantSlug="fc-test"
        initialRegistrations={FIXTURES}
        canEdit
        locale="de-CH"
        timezone="Europe/Zurich"
      />,
    );

    expect(screen.getByRole("heading", { name: "Registrierungen" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Operative Kennzahlen" })).toBeTruthy();
    expect(screen.getByText("Anna Neu")).toBeTruthy();
    expect(screen.getByText("Ben Zuweisen")).toBeTruthy();
  });

  it("filters rows when Neu KPI is toggled", () => {
    render(
      <RegistrationInbox tenantSlug="fc-test" initialRegistrations={FIXTURES} canEdit />,
    );

    const kpiGroup = screen.getByRole("group", { name: "Operative Kennzahlen" });
    fireEvent.click(within(kpiGroup).getByRole("button", { name: /Neu/i }));

    expect(screen.getByText("Anna Neu")).toBeTruthy();
    expect(screen.getByText("Clara Duplikat")).toBeTruthy();
    expect(screen.queryByText("Ben Zuweisen")).toBeNull();
  });

  it("applies and clears an independent filter using a labelled keyboard switch", async () => {
    const user=userEvent.setup();
    render(<RegistrationInbox tenantSlug="fc-test" initialRegistrations={FIXTURES} canEdit />);
    await user.click(screen.getByRole("button",{name:"Weitere Filter"}));
    const duplicate=await screen.findByRole("switch",{name:"Hat Duplikat"});
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(duplicate).toHaveAttribute("aria-checked","false");
    duplicate.focus();await user.keyboard(" ");
    expect(duplicate).toHaveAttribute("aria-checked","true");
    expect(screen.getByText("Clara Duplikat")).toBeTruthy();
    expect(screen.queryByText("Anna Neu")).toBeNull();
    await user.click(duplicate);
    expect(duplicate).toHaveAttribute("aria-checked","false");
    expect(screen.getByText("Anna Neu")).toBeTruthy();
  });

  it("filters by search query", () => {
    render(
      <RegistrationInbox tenantSlug="fc-test" initialRegistrations={FIXTURES} canEdit />,
    );

    fireEvent.change(screen.getByLabelText("Suche Anmeldungen"), {
      target: { value: "Ben" },
    });

    expect(screen.getByText("Ben Zuweisen")).toBeTruthy();
    expect(screen.queryByText("Anna Neu")).toBeNull();
  });

  it("opens and closes the detail drawer", () => {
    render(
      <RegistrationInbox tenantSlug="fc-test" initialRegistrations={FIXTURES} canEdit />,
    );

    fireEvent.click(screen.getByText("Anna Neu"));
    expect(screen.getByTestId("registration-drawer")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Schließen" }));
    expect(screen.queryByTestId("registration-drawer")).toBeNull();
  });

  it("shows filtered-empty guidance", () => {
    render(
      <RegistrationInbox tenantSlug="fc-test" initialRegistrations={FIXTURES} canEdit />,
    );

    fireEvent.change(screen.getByLabelText("Suche Anmeldungen"), {
      target: { value: "unbekannt-xyz" },
    });

    expect(screen.getByText("Keine Treffer")).toBeTruthy();
    expect(screen.getByText(/Suchbegriff anpassen oder Filter zurücksetzen/)).toBeTruthy();
  });
});

it("renders 30 rows at a time but searches all 1,000 applicants and opens an offscreen result", () => {
  const rows = Array.from({ length: 1000 }, (_, index) => ({
    ...FIXTURES[0], id: String(index), firstName: "Test", lastName: "Person-" + index,
  }));
  const ui = render(<RegistrationInbox tenantSlug="test" initialRegistrations={rows} canEdit={false} />);
  expect(ui.container.querySelectorAll("tbody tr")).toHaveLength(30);
  // JSDOM has no layout/scrollIntoView; assert the actual UI requests scroll
  // and focuses the first newly revealed applicant without altering production.
  const previous=Object.getOwnPropertyDescriptor(HTMLElement.prototype,"scrollIntoView");
  const scroll=vi.fn();
  Object.defineProperty(HTMLElement.prototype,"scrollIntoView",{configurable:true,value:scroll});
  try{
    fireEvent.click(ui.getByText("Weitere anzeigen (30)"));
    expect(ui.container.querySelectorAll("tbody tr")).toHaveLength(60);
    expect(ui.getByRole("button",{name:"Details öffnen für Test Person-30"})).toHaveFocus();
    expect(scroll).toHaveBeenCalledWith({block:"nearest",inline:"nearest"});
  }finally{
    if(previous)Object.defineProperty(HTMLElement.prototype,"scrollIntoView",previous);
    else Reflect.deleteProperty(HTMLElement.prototype,"scrollIntoView");
  }
  const search = ui.getByPlaceholderText("Suche Anmeldungen…");
  fireEvent.change(search, { target: { value: "Person-999" } });
  expect(ui.container.querySelectorAll("tbody tr")).toHaveLength(1);
  fireEvent.click(ui.getByRole("button", { name: "Details öffnen für Test Person-999" }));
  expect(ui.getByTestId("registration-drawer")).toBeTruthy();
  fireEvent.click(ui.getByText("Schließen"));
  fireEvent.change(search, { target: { value: "" } });
  expect(ui.getByText("30 von 1000 angezeigt")).toBeTruthy();
});

it("uses the archive counters as reversible filters without presenting an edit as a decision", () => {
  const ui = render(<RegistrationInbox tenantSlug="test" workspaceMode="archive" canEdit={false}
    initialRegistrations={[{ ...FIXTURES[0], status: "ACCEPTED" }, { ...FIXTURES[1], status: "ARCHIVED" }]} />);
  const accepted = ui.getByRole("button", { name: /Angenommen/ });
  fireEvent.click(accepted);
  expect(ui.container.querySelectorAll("tbody tr")).toHaveLength(1);
  expect(ui.getByText(/Geändert /)).toBeTruthy();
  expect(ui.queryByText("Ben Zuweisen")).toBeNull();
  fireEvent.click(accepted);
  expect(ui.getByText("Ben Zuweisen")).toBeTruthy();
});

it("filters every website registration type without displaying raw enum names", () => {
  const types = ["MITGLIEDSCHAFT", "FREIWILLIGENMELDUNG", "SCHIEDSRICHTERANMELDUNG", "CAMP_ANMELDUNG", "VERANSTALTUNGSANMELDUNG"] as const;
  const rows = types.map((type, index) => ({ ...FIXTURES[0], id: type, type, firstName: "QA" + index }));
  const ui = render(<RegistrationInbox tenantSlug="test" initialRegistrations={rows} canEdit={false} />);
  const filter = ui.getByRole("combobox", { name: "Typ" });
  for (const [index, type] of types.entries()) {
    fireEvent.change(filter, { target: { value: type } });
    expect(ui.getByText("QA" + index + " Neu")).toBeTruthy();
    expect(ui.container.querySelectorAll("tbody tr")).toHaveLength(1);
    expect(ui.container.textContent).not.toContain(type);
  }
});
