// @vitest-environment jsdom
import {afterEach,it,expect,vi} from "vitest";
import {render,screen,fireEvent,cleanup} from "@testing-library/react";
import {ConsentCampaignReview} from "@/components/consent/ConsentCampaignReview";
import {reviewConsentCampaignRecipients} from "@/app/(admin)/dashboard/persons/consent-campaign-actions";
vi.mock("@/app/(admin)/dashboard/persons/consent-campaign-actions",()=>({reviewConsentCampaignRecipients:vi.fn(),prepareConsentCampaign:vi.fn(),readConsentCampaignQueue:vi.fn(),approveConsentCampaign:vi.fn(),sendConsentCampaignBatch:vi.fn(),listConsentCampaigns:vi.fn(),cancelConsentCampaign:vi.fn(),previewConsentCampaignReminders:vi.fn(),prepareConsentReminderRound:vi.fn()}));
const child={id:"child",name:"Sam Beispiel",imageUrl:null},parent={id:"parent",name:"Alex Beispiel",imageUrl:null};
afterEach(()=>{cleanup();vi.clearAllMocks();});
function open(){fireEvent.click(screen.getByRole("button",{name:"Einladungskontakte prüfen"}));}
it("opens without loading contact addresses and requires explicit selection",()=>{
 render(<ConsentCampaignReview persons={[child]}/>);open();
 expect(reviewConsentCampaignRecipients).not.toHaveBeenCalled();
 expect(screen.getByRole("button",{name:"Ausgewählte Kontakte prüfen"})).toBeDisabled();
 fireEvent.click(screen.getByRole("switch",{name:"Sam Beispiel prüfen"}));
 expect(reviewConsentCampaignRecipients).not.toHaveBeenCalled();
 expect(screen.getByRole("button",{name:"Ausgewählte Kontakte prüfen"})).not.toBeDisabled();
});
it("renders existing contact and held exception without a send action",async()=>{
 vi.mocked(reviewConsentCampaignRecipients).mockResolvedValue({ok:true,checkedAt:"2026-12-15T12:00:00.000Z",review:{fingerprint:"a".repeat(64),templateVersionId:"policy",wordingHash:"a".repeat(64),subjectCount:1,ready:1,held:0,rows:[{subject:child,responder:parent,email:"alex@example.invalid",state:"READY",reason:null}]}});
 render(<ConsentCampaignReview persons={[child]}/>);open();fireEvent.click(screen.getByRole("switch",{name:"Sam Beispiel prüfen"}));fireEvent.click(screen.getByRole("button",{name:"Ausgewählte Kontakte prüfen"}));
 expect(await screen.findByText("Einladungskontakt: alex@example.invalid")).toBeTruthy();
 expect(reviewConsentCampaignRecipients).toHaveBeenCalledWith(["child"],true);
 expect(screen.queryByRole("button",{name:/versenden|senden/i})).toBeNull();
 fireEvent.click(screen.getByRole("switch",{name:"Sam Beispiel prüfen"}));
 expect(screen.queryByText("Einladungskontakt: alex@example.invalid")).toBeNull();
});
it("does not disclose raw backend failures",async()=>{
 vi.mocked(reviewConsentCampaignRecipients).mockRejectedValue(Error("private internal details"));
 render(<ConsentCampaignReview persons={[child]}/>);open();fireEvent.click(screen.getByRole("switch",{name:"Sam Beispiel prüfen"}));fireEvent.click(screen.getByRole("button",{name:"Ausgewählte Kontakte prüfen"}));
 expect(await screen.findByRole("alert")).toBeTruthy();expect(screen.queryByText("private internal details")).toBeNull();
});

it("holds competing respondent identities with clear guidance and no preparation",async()=>{
 const other={...parent,id:"other-parent",name:"Casey Beispiel"};
 vi.mocked(reviewConsentCampaignRecipients).mockResolvedValue({ok:true,canReviewSelf:false,checkedAt:"2026-12-15T12:00:00.000Z",review:{fingerprint:"a".repeat(64),templateVersionId:"policy",wordingHash:"a".repeat(64),subjectCount:1,ready:0,held:2,rows:[{subject:child,responder:parent,email:null,state:"HELD",reason:"EMAIL_CONFLICT"},{subject:child,responder:other,email:null,state:"HELD",reason:"EMAIL_CONFLICT"}]}});
 render(<ConsentCampaignReview persons={[child]}/>);open();fireEvent.click(screen.getByRole("switch",{name:"Sam Beispiel prüfen"}));fireEvent.click(screen.getByRole("button",{name:"Ausgewählte Kontakte prüfen"}));
 expect(await screen.findAllByText("Zurückgestellt: E-Mail-Adresse und antwortende Person klären.")).toHaveLength(2);
 expect(screen.queryByText(/Einladungskontakt:/)).toBeNull();
 expect(screen.getByRole("button",{name:"Einladungen vorbereiten (0)"})).toBeDisabled();
 expect(screen.queryByRole("button",{name:/versenden|senden/i})).toBeNull();
});

it("reports current address coverage separately without exposing unverified mailboxes or making them ready",async()=>{
 vi.mocked(reviewConsentCampaignRecipients).mockResolvedValue({ok:true,canReviewSelf:false,checkedAt:"2026-12-20T08:00:00.000Z",contactCoverage:{state:"REVIEWED",reviewedAt:"2026-12-20T07:00:00.000Z",known:3,covered:0,unverified:3,notInReview:0,subjects:[{personId:"child",state:"REVIEWED",known:3,covered:0,unverified:3}]},review:{fingerprint:"a".repeat(64),templateVersionId:"policy",wordingHash:"a".repeat(64),subjectCount:1,ready:0,held:1,rows:[{subject:child,responder:null,email:null,state:"HELD",reason:"NO_RESPONDER"}]}});
 render(<ConsentCampaignReview persons={[child]}/>);open();fireEvent.click(screen.getByRole("switch",{name:"Sam Beispiel prüfen"}));fireEvent.click(screen.getByRole("button",{name:"Ausgewählte Kontakte prüfen"}));
 expect(await screen.findByText(/3 ohne geeignete Antwortzuordnung/)).toBeTruthy();
 expect(screen.queryByText(/Einladungskontakt:/)).toBeNull();
 expect(screen.getByRole("button",{name:"Einladungen vorbereiten (0)"})).toBeDisabled();
});
it("distinguishes an unavailable source review from zero known addresses",async()=>{
 vi.mocked(reviewConsentCampaignRecipients).mockResolvedValue({ok:true,canReviewSelf:false,checkedAt:"2026-12-20T08:00:00.000Z",contactCoverage:{state:"UNAVAILABLE"},review:{fingerprint:"a".repeat(64),templateVersionId:"policy",wordingHash:"a".repeat(64),subjectCount:1,ready:0,held:1,rows:[{subject:child,responder:null,email:null,state:"HELD",reason:"NO_RESPONDER"}]}});
 render(<ConsentCampaignReview persons={[child]}/>);open();fireEvent.click(screen.getByRole("switch",{name:"Sam Beispiel prüfen"}));fireEvent.click(screen.getByRole("button",{name:"Ausgewählte Kontakte prüfen"}));
 expect(await screen.findByText(/Abdeckung der bekannten Importadressen ist nicht prüfbar/)).toBeTruthy();
 expect(screen.getByRole("button",{name:"Einladungen vorbereiten (0)"})).toBeDisabled();
});
