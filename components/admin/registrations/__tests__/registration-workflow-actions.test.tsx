// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { RegistrationListItem } from "@/lib/registrations/queries";
import RegistrationWorkflowPanel from "../RegistrationWorkflowPanel";

vi.mock("../RegistrationTimelinePanel", () => ({ default: () => null }));
vi.mock("../AddToWaitingListDialog", () => ({ AddToWaitingListDialog: () => null }));
vi.mock("../WaitingListCoordinatorPicker", () => ({ WaitingListCoordinatorPicker: () => null }));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function setup(canEdit: boolean, status: RegistrationListItem["status"] = "NEW", drawer = true) {
  const registration = {
    id: "r1", status, type: "PROBETRAINING", birthYear: 2016, email: "qa@example.invalid",
    payloadJson: {possibleDuplicate: true}, personId: null,
    personMatch: {status: "POSSIBLE", candidates: [
      {id:"p1", firstName:"Test", lastName:"Person", reasons:["NAME"]},
    ]},
  } as unknown as RegistrationListItem;
  const onUpdate = vi.fn();
  render(<RegistrationWorkflowPanel registration={registration} tenantSlug="qa"
    canEdit={canEdit} showContactAction={!drawer} showInlineTimeline={false}
    assignableUsers={[]} targetGroups={[]} onUpdate={onUpdate} />);
  return {registration, onUpdate};
}

describe("registration workflow actions", () => {
  it("keeps the match readable without no-op edits or a duplicate contact link in the drawer", () => {
    setup(false);
    expect(screen.getByText("Test Person")).toBeVisible();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link", {name:"Kontaktieren"})).toBeNull();
  });
  it.each(["ACCEPTED","REJECTED","ARCHIVED"] as const)("does not reopen %s through a contact shortcut", status => {
    setup(true, status, false);
    expect(screen.getByRole("link", {name:"Kontaktieren"})).toHaveAttribute("href","mailto:qa@example.invalid");
    expect(screen.queryByRole("button", {name:/Als kontaktiert|Auf Warteliste|Archivieren/})).toBeNull();
  });
  it("keeps duplicate confirmation local and lets an editor link instead", async () => {
    const request = vi.fn();
    vi.stubGlobal("fetch",request);
    const {registration,onUpdate} = setup(true);
    fireEvent.click(screen.getByRole("button",{name:"In Vereinsverwaltung aufnehmen"}));
    expect(screen.getByRole("button",{name:"Trotzdem neue Person anlegen"})).toBeVisible();
    expect(request).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button",{name:"Abbrechen"}));
    const linked = {...registration, personId:"p1"};
    request.mockResolvedValueOnce({ok:true,json:async()=>({registration:linked})});
    fireEvent.click(screen.getByRole("button",{name:/Mit bestehender Person/}));
    await waitFor(()=>expect(onUpdate).toHaveBeenCalledWith(linked));
    expect(request).toHaveBeenCalledExactlyOnceWith("/api/tenants/qa/registrations/r1",
      expect.objectContaining({method:"PATCH",body:JSON.stringify({personId:"p1"})}));
  });
});
