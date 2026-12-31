// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import TeamWorkspaceFormalComposer from "../TeamWorkspaceFormalComposer";
const mock=vi.hoisted(()=>({save:vi.fn(),preview:vi.fn(),publish:vi.fn()}));
vi.mock("@/app/(admin)/dashboard/teams/[teamId]/kommunikation/actions",()=>({
  saveTeamWorkspaceDraftAction:mock.save,previewTeamWorkspaceAudienceAction:mock.preview,publishTeamWorkspaceDraftAction:mock.publish,
}));
const draft={id:"draft",revision:"2026-12-31T07:00:00.000Z",kind:"ANNOUNCEMENT" as const,subject:"Training",bodyText:"Details",audiencePreset:"ALL" as const,acknowledgementRequired:false};
beforeEach(()=>{vi.resetAllMocks();mock.save.mockResolvedValue({ok:true,draft});mock.preview.mockResolvedValue({ok:true,counts:{accounts:3,viaGuardian:1}});mock.publish.mockResolvedValue({ok:true});});
function setup(draftOnly:boolean){
  const onSaved=vi.fn(),onPublished=vi.fn();
  render(<TeamWorkspaceFormalComposer teamId="team" mode="ANNOUNCEMENT" teamName="Team" seasonName="Current" drafts={[draft]} draftOnly={draftOnly} onSaved={onSaved} onPublished={onPublished}/>);
  return {onSaved,onPublished};
}
it("loads saved draft, shows aggregate preview and never provides publication in acceptance",async()=>{
  setup(true);
  fireEvent.click(screen.getByTestId("team-workspace-draft-draft"));
  expect((screen.getByTestId("team-workspace-body") as HTMLTextAreaElement).value).toBe("Details");
  fireEvent.click(screen.getByTestId("team-workspace-preview"));
  await waitFor(()=>expect(screen.getByTestId("team-workspace-audience-count").textContent).toBe("3"));
  expect(mock.preview).toHaveBeenCalledWith("team","ALL");
  expect(screen.queryByTestId("team-workspace-publish")).toBeNull();
  fireEvent.change(screen.getByTestId("team-workspace-audience-select"),{target:{value:"PLAYERS"}});
  expect(screen.getByTestId("team-workspace-audience-count").textContent).toBe("–");
});
it("requires saved exact revision and an audience preview before publication",async()=>{
  const {onSaved,onPublished}=setup(false);
  fireEvent.change(screen.getByTestId("team-workspace-subject"),{target:{value:"Training"}});
  fireEvent.change(screen.getByTestId("team-workspace-body"),{target:{value:"Details"}});
  expect((screen.getByTestId("team-workspace-publish") as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByTestId("team-workspace-save"));
  await waitFor(()=>expect(onSaved).toHaveBeenCalledWith(draft));
  fireEvent.click(screen.getByTestId("team-workspace-preview"));
  await waitFor(()=>expect((screen.getByTestId("team-workspace-publish") as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByTestId("team-workspace-publish"));
  await waitFor(()=>expect(onPublished).toHaveBeenCalled());
  expect(mock.publish).toHaveBeenCalledWith("team",{id:"draft",revision:draft.revision,expectedAccounts:3});
});
