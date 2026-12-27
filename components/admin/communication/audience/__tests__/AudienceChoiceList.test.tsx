// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AudienceChoiceList } from "../AudienceChoiceList";
import { sponsorChoices, sponsorSummary } from "../sponsor-choices";
import { SponsorAudienceFields } from "../SponsorAudienceFields";
import CampaignComposer from "../../campaign/CampaignComposer";
import VorlageManagementForm from "../../vorlagen/VorlageManagementForm";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const orgs = [
  { id: "a", name: "West AG", contacts: [
    { id: "one", displayName: "Alpha Test", isPrimary: true },
    { id: "two", displayName: "Beta Test", isPrimary: false },
  ] },
  { id: "b", name: "Ost AG", contacts: [{ id: "three", displayName: "Gamma Test", isPrimary: false }] },
];

it("counts only editable matches and retains archived and unloaded choices across filters", () => {
  const rows = Array.from({ length: 25 }, (_, i) => ({
    id: String(i), name: (i < 14 ? "West " : "Ost ") + i, locked: i < 2,
  }));
  const change = vi.fn();
  function Fixture() {
    const [ids, setIds] = useState(["0", "21", "missing"]);
    return <AudienceChoiceList options={[...rows, rows[4]!]} selected={ids} label="Zielgruppen"
      change={next => { change(next); setIds(next); }} limit={20} />;
  }
  render(<Fixture />);
  expect(screen.getByText(/Maximal 20/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Alle/ })).toBeNull();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "WEST" } });
  expect(screen.getByText(/1 nicht geladen/)).toBeInTheDocument();
  expect(screen.getByRole("switch", { name: "West 0" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Alle 12 auswählen" }));
  expect(change).toHaveBeenLastCalledWith(["0", "21", "missing", ...rows.slice(2, 14).map(r => r.id)]);
  fireEvent.click(screen.getByRole("button", { name: "Nächste" }));
  fireEvent.click(screen.getByRole("button", { name: "12 abwählen" }));
  expect(change).toHaveBeenLastCalledWith(["0", "21", "missing"]);
  fireEvent.click(screen.getByRole("button", { name: "Nur Auswahl" }));
  expect(screen.getByRole("switch", { name: "West 0" })).toBeChecked();
  expect(screen.queryByRole("button", { name: /abwählen/ })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Suche löschen" }));
  expect(screen.getByRole("searchbox")).toHaveFocus();
  expect(screen.getByRole("switch", { name: "Ost 21" })).toBeChecked();
});

it("keeps the individual cap and read-only mode intact", () => {
  const change = vi.fn();
  const props = { options: orgs, selected: ["a"], change, label: "Organisationen", limit: 1 };
  const { rerender } = render(<AudienceChoiceList {...props} />);
  expect(screen.getByLabelText("Ost AG")).toBeDisabled();
  rerender(<AudienceChoiceList {...props} disabled />);
  expect(screen.queryByRole("button", { name: /abwählen/ })).toBeNull();
  expect(screen.getByLabelText("West AG")).toBeDisabled();
  expect(change).not.toHaveBeenCalled();
});

it("separates explicit and organisation coverage and labels the contact-only summary", () => {
  const choices = sponsorChoices(orgs, ["a"], ["one"]);
  const onContacts = vi.fn();
  const onOrgs = vi.fn();
  render(<SponsorAudienceFields choices={choices} orgIds={["a"]} contactIds={["one"]}
    disabled={false} onContacts={onContacts} onOrgs={onOrgs} />);
  const list = within(screen.getByRole("group", { name: "Direkte Kontakte" }));
  expect(list.getByRole("switch", { name: /Beta Test.*West AG.*enthalten/ })).toBeDisabled();
  expect(list.getByRole("switch", { name: /Alpha Test.*Hauptkontakt/ })).toBeChecked();
  fireEvent.click(list.getByRole("button", { name: "Alle 2 auswählen" }));
  expect(onContacts).toHaveBeenCalledWith(["one", "three"]);
  expect(onOrgs).not.toHaveBeenCalled();
  expect(sponsorSummary([], ["one"], choices)).toBe("Direkt · Alpha Test");
});

it("round-trips a contact-only template without replacing it with the entire organisation", async () => {
  const save = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => Response.json({ id: "template" }));
  vi.stubGlobal("fetch", save);
  render(<VorlageManagementForm mode="edit" templateId="template" targetGroups={[]} canPlanSponsorCampaign
    sponsorOrganisations={[{ id: "a", name: "West AG", contacts: [
      { id: "one", displayName: "Alpha Test", isPrimary: true },
    ] }]}
    defaultValues={{ kind: "CAMPAIGN", name: "Test", bodyText: "Beispiel",
      audienceSpec: { composition: "UNION", components: [{ sponsor: { sponsorContactIds: ["one"] } }] },
    }} />);
  const next = () => fireEvent.click(screen.getByRole("button", { name: "Weiter" }));
  next();
  next();
  expect(screen.getByRole("switch", { name: /Alpha Test/ })).toBeChecked();
  next();
  expect(screen.getByText("Direkt · Alpha Test")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Speichern" }));
  await waitFor(() => expect(save).toHaveBeenCalledWith("/api/communication/templates/template",
    expect.objectContaining({ method: "PATCH" })));
  const call = save.mock.calls.find(([url]) => url.endsWith("/templates/template"))!;
  expect(JSON.parse(String(call[1].body)).audienceSpec.components).toEqual([
    { sponsor: { sponsorOrganisationIds: [], sponsorContactIds: ["one"] } },
  ]);
});

it("ignores a late campaign preview after clearing the scope and retries a failed preview", async () => {
  let finish!: (value: Response) => void;
  const first = new Promise<Response>(resolve => { finish = resolve; });
  const preview = vi.fn().mockReturnValueOnce(first)
    .mockResolvedValueOnce(new Response("{}", { status: 500 }))
    .mockResolvedValueOnce(Response.json({ effective: -1 }))
    .mockResolvedValueOnce(Response.json({ candidates: 8, effective: 7, excluded: 1 }));
  vi.stubGlobal("fetch", (url: string, init: RequestInit) =>
    url.endsWith("/audience/preview") ? preview(init) : Promise.resolve(Response.json({})));
  render(<CampaignComposer targetGroups={[]} />);
  fireEvent.change(screen.getByLabelText("Zweck"), { target: { value: "CLUB_INFORMATION" } });
  const wholeClub = screen.getByTestId("communication-audience-whole-org");
  fireEvent.click(wholeClub);
  await waitFor(() => expect(preview).toHaveBeenCalledTimes(1), { timeout: 2500 });
  fireEvent.click(wholeClub);
  expect(preview.mock.calls[0]![0].signal.aborted).toBe(true);
  await act(async () => { finish(Response.json({ effective: 99 })); await first; });
  expect(screen.queryByText("99")).toBeNull();
  fireEvent.click(wholeClub);
  fireEvent.click(await screen.findByRole("button", { name: "Erneut versuchen" }, { timeout: 2500 }));
  expect(await screen.findByText("Vorschau nicht verfügbar", {}, { timeout: 2500 })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
  expect(await screen.findByText("7", { selector: "strong" }, { timeout: 2500 })).toBeInTheDocument();
  expect(preview).toHaveBeenCalledTimes(4);
  expect(JSON.parse(preview.mock.calls[3]![0].body)).toMatchObject({
    context: "CAMPAIGN", purpose: "CLUB_INFORMATION", includeRecipientDetail: false,
  });
}, 10000);

it("keeps a preselected sponsor campaign draft-only even when the purpose changes", async () => {
  const network = vi.fn(async () => Response.json({}));
  vi.stubGlobal("fetch", network);
  render(<CampaignComposer targetGroups={[]} canPlanSponsorCampaign sponsorOrganisations={orgs}
    initialAudienceMode="SPONSORS" initialSponsorMode="SELECTED" initialSponsorContactIds={["one"]} />);
  for (const purpose of ["CLUB_INFORMATION", "PARTNER_ADVERTISING"]) {
    fireEvent.change(screen.getByLabelText("Zweck"), { target: { value: purpose } });
    expect(screen.getByText("Vorschau gesperrt")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Erneut versuchen" })).toBeNull();
  }
  await act(async () => { await Promise.resolve(); });
  expect(network.mock.calls).toEqual([["/api/communication/email/senders/readiness"]]);
});
