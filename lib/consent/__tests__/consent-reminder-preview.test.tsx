// @vitest-environment jsdom
import {afterEach,it,expect,vi} from "vitest";
import {render,screen,fireEvent,cleanup} from "@testing-library/react";
import {ConsentReminderPreview} from "@/components/consent/ConsentReminderPreview";
import {previewConsentCampaignReminders} from "@/app/(admin)/dashboard/persons/consent-campaign-actions";
vi.mock("@/app/(admin)/dashboard/persons/consent-campaign-actions",()=>({previewConsentCampaignReminders:vi.fn()}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
const person={id:"child",name:"Sam Beispiel",imageUrl:null},parent={id:"parent",name:"Alex Beispiel",imageUrl:null};
function result(answered=false){return {ok:true as const,preview:{fingerprint:"a".repeat(64),checkedAt:"2026-12-15T12:00:00Z",counts:{candidates:answered?0:1,answered:answered?1:0,held:0},rows:[{deliveryId:"delivery",invitationId:"invitation",subjectPersonId:"child",responderPersonId:"parent",templateVersionId:"template",wordingHash:"b".repeat(64),status:answered?"ANSWERED" as const:"CANDIDATE" as const,reason:answered?"RESPONSE_RECORDED":"NO_RESPONSE",email:answered?null:"alex@example.invalid",renewalRequired:!answered,subject:person,responder:parent}]}};}
it("checks only after an explicit click and exposes no send action",async()=>{
 vi.mocked(previewConsentCampaignReminders).mockResolvedValue(result());
 render(<ConsentReminderPreview campaignKey="campaign"/>);expect(previewConsentCampaignReminders).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole("button",{name:"Antwortstatus prüfen"}));
 await screen.findByText("Noch keine Antwort · alex@example.invalid");
 expect(screen.getByText("Der Link muss vor einer Erinnerung erneuert werden.")).toBeTruthy();
 expect(previewConsentCampaignReminders).toHaveBeenCalledWith("campaign");expect(screen.queryByRole("button",{name:/senden|versenden/i})).toBeNull();
});
it("refreshing after a response removes the candidate address",async()=>{
 vi.mocked(previewConsentCampaignReminders).mockResolvedValueOnce(result()).mockResolvedValueOnce(result(true));
 render(<ConsentReminderPreview campaignKey="campaign"/>);fireEvent.click(screen.getByRole("button",{name:"Antwortstatus prüfen"}));await screen.findByText("Noch keine Antwort · alex@example.invalid");
 fireEvent.click(screen.getByRole("button",{name:"Antwortstatus prüfen"}));await screen.findByText("Antwort liegt vor · keine Erinnerung.");
 expect(screen.queryByText(/alex@example.invalid/)).toBeNull();
});
it("keeps backend details out of failure messages",async()=>{
 vi.mocked(previewConsentCampaignReminders).mockRejectedValue(Error("private database contents"));
 render(<ConsentReminderPreview campaignKey="campaign"/>);fireEvent.click(screen.getByRole("button",{name:"Antwortstatus prüfen"}));await screen.findByRole("alert");
 expect(screen.queryByText("private database contents")).toBeNull();
});
