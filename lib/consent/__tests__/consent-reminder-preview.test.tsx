// @vitest-environment jsdom
import {afterEach,it,expect,vi} from "vitest";
import {render,screen,fireEvent,cleanup} from "@testing-library/react";
import {ConsentReminderPreview} from "@/components/consent/ConsentReminderPreview";
import {previewConsentCampaignReminders,prepareConsentReminderRound} from "@/app/(admin)/dashboard/persons/consent-campaign-actions";
vi.mock("@/app/(admin)/dashboard/persons/consent-campaign-actions",()=>({previewConsentCampaignReminders:vi.fn(),prepareConsentReminderRound:vi.fn()}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
const person={id:"child",name:"Sam Beispiel",imageUrl:null},parent={id:"parent",name:"Alex Beispiel",imageUrl:null};
function result(answered=false){return {ok:true as const,preparationEnabled:true,preview:{fingerprint:"a".repeat(64),checkedAt:"2026-12-15T12:00:00Z",counts:{candidates:answered?0:1,answered:answered?1:0,held:0},rows:[{deliveryId:"delivery",invitationId:"invitation",subjectPersonId:"child",responderPersonId:"parent",templateVersionId:"template",wordingHash:"b".repeat(64),status:answered?"ANSWERED" as const:"CANDIDATE" as const,reason:answered?"RESPONSE_RECORDED":"NO_RESPONSE",email:answered?null:"alex@example.invalid",renewalRequired:!answered,subject:person,responder:parent,reminderCount:0,lastReminderAt:null,nextEligibleAt:null}]}};}
const queue={ok:true as const,campaignKey:"ad14d8c2-3523-45eb-91fc-8bc44cb113ba",recoveryOnly:false,canReadAudit:true,sendingEnabled:false,queue:{fingerprint:"c".repeat(64),items:[{id:"reminder",providerCheckState:null,providerCheckReason:null,isReminder:true,attempts:0,state:"PREPARED",subject:person,responder:parent,email:"alex@example.invalid",expiresAt:"2026-12-22T12:00:00Z",reviewed:false}]}};
it("requires explicit preview selection and preparation without sending",async()=>{
 const onPrepared=vi.fn();vi.mocked(previewConsentCampaignReminders).mockResolvedValue(result());vi.mocked(prepareConsentReminderRound).mockResolvedValue(queue);
 render(<ConsentReminderPreview campaignKey="campaign" onPrepared={onPrepared}/>);expect(previewConsentCampaignReminders).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole("button",{name:"Antwortstatus prüfen"}));await screen.findByText("Noch keine Antwort · alex@example.invalid");
 expect(screen.getByRole("button",{name:"Erinnerungen vorbereiten (0)"})).toBeDisabled();
 fireEvent.click(screen.getByRole("switch"));expect(prepareConsentReminderRound).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole("button",{name:"Erinnerungen vorbereiten (1)"}));await vi.waitFor(()=>expect(onPrepared).toHaveBeenCalledWith(queue));
 expect(vi.mocked(prepareConsentReminderRound).mock.calls[0][0].deliveryIds).toEqual(["delivery"]);expect(screen.queryByRole("button",{name:/senden|versenden/i})).toBeNull();
});
it("selects all eligible identities without merging a shared mailbox",async()=>{
 const r=result();r.preview.rows.push({...r.preview.rows[0],deliveryId:"second",invitationId:"second-invitation",subjectPersonId:"sibling",subject:{...person,id:"sibling",name:"Samira Beispiel"}});r.preview.counts.candidates=2;
 vi.mocked(previewConsentCampaignReminders).mockResolvedValue(r);vi.mocked(prepareConsentReminderRound).mockResolvedValue(queue);
 render(<ConsentReminderPreview campaignKey="campaign" onPrepared={vi.fn()}/>);fireEvent.click(screen.getByRole("button",{name:"Antwortstatus prüfen"}));await screen.findByText("Samira Beispiel");
 fireEvent.click(screen.getByRole("button",{name:"Alle geeigneten Kontakte auswählen"}));fireEvent.click(screen.getByRole("button",{name:"Erinnerungen vorbereiten (2)"}));
 await vi.waitFor(()=>expect(prepareConsentReminderRound).toHaveBeenCalled());expect(vi.mocked(prepareConsentReminderRound).mock.calls[0][0].deliveryIds).toEqual(["delivery","second"]);
});
it("refreshing after a response removes its address and selection",async()=>{
 vi.mocked(previewConsentCampaignReminders).mockResolvedValueOnce(result()).mockResolvedValueOnce(result(true));
 render(<ConsentReminderPreview campaignKey="campaign" onPrepared={vi.fn()}/>);fireEvent.click(screen.getByRole("button",{name:"Antwortstatus prüfen"}));await screen.findByText("Noch keine Antwort · alex@example.invalid");fireEvent.click(screen.getByRole("switch"));
 fireEvent.click(screen.getByRole("button",{name:"Antwortstatus prüfen"}));await screen.findByText("Antwort liegt vor · keine Erinnerung.");expect(screen.queryByText(/alex@example.invalid/)).toBeNull();expect(screen.getByRole("button",{name:"Erinnerungen vorbereiten (0)"})).toBeDisabled();
});
it("uncertain preparation retries reuse their round identifier",async()=>{
 vi.mocked(previewConsentCampaignReminders).mockResolvedValue(result());vi.mocked(prepareConsentReminderRound).mockRejectedValueOnce(Error("private")).mockResolvedValueOnce(queue);
 render(<ConsentReminderPreview campaignKey="campaign" onPrepared={vi.fn()}/>);fireEvent.click(screen.getByRole("button",{name:"Antwortstatus prüfen"}));await screen.findByText("Noch keine Antwort · alex@example.invalid");fireEvent.click(screen.getByRole("switch"));
 fireEvent.click(screen.getByRole("button",{name:"Erinnerungen vorbereiten (1)"}));await screen.findByRole("alert");fireEvent.click(screen.getByRole("button",{name:"Erinnerungen vorbereiten (1)"}));
 await vi.waitFor(()=>expect(prepareConsentReminderRound).toHaveBeenCalledTimes(2));expect(vi.mocked(prepareConsentReminderRound).mock.calls[0][0].roundKey).toBe(vi.mocked(prepareConsentReminderRound).mock.calls[1][0].roundKey);
});
it("keeps private errors out of status messages",async()=>{vi.mocked(previewConsentCampaignReminders).mockRejectedValue(Error("private data"));render(<ConsentReminderPreview campaignKey="campaign"/>);fireEvent.click(screen.getByRole("button",{name:"Antwortstatus prüfen"}));await screen.findByRole("alert");expect(screen.queryByText("private data")).toBeNull();});

it("binds manual preparation to the exact preview and clears selection on regular review",async()=>{
 vi.mocked(previewConsentCampaignReminders).mockResolvedValue(result());
 vi.mocked(prepareConsentReminderRound).mockResolvedValue({ok:false});
 render(<ConsentReminderPreview campaignKey="campaign" onPrepared={vi.fn()}/>);
 fireEvent.click(screen.getByRole("button",{name:"Manuell erinnern"}));
 await screen.findByText(/Manuelle Auswahl ohne Wartefrist/);
 const key=vi.mocked(previewConsentCampaignReminders).mock.calls[0][1];
 expect(key).toMatch(/-manual$/);
 fireEvent.click(screen.getByRole("button",{name:"Alle geeigneten Kontakte auswählen"}));
 fireEvent.click(screen.getByRole("button",{name:"Erinnerungen vorbereiten (1)"}));
 await screen.findByRole("alert");
 expect(prepareConsentReminderRound).toHaveBeenCalledWith(expect.objectContaining({roundKey:key,manual:true,deliveryIds:["delivery"]}));
 fireEvent.click(screen.getByRole("button",{name:"Antwortstatus prüfen"}));
 await screen.findByText(/Noch keine Antwort/);
 expect(screen.queryByText(/Manuelle Auswahl ohne Wartefrist/)).toBeNull();
 expect(screen.getByRole("button",{name:"Erinnerungen vorbereiten (0)"})).toBeTruthy();
});
