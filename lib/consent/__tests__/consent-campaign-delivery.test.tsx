// @vitest-environment jsdom
import {afterEach,it,expect,vi} from "vitest";
import {render,screen,fireEvent,cleanup} from "@testing-library/react";
import {ConsentCampaignDelivery} from "@/components/consent/ConsentCampaignDelivery";
import {prepareConsentCampaign,approveConsentCampaign,sendConsentCampaignBatch,cancelConsentCampaign,readConsentCampaignQueue,listConsentCampaigns} from "@/app/(admin)/dashboard/persons/consent-campaign-actions";
vi.mock("@/app/(admin)/dashboard/persons/consent-campaign-actions",()=>({prepareConsentCampaign:vi.fn(),readConsentCampaignQueue:vi.fn(),approveConsentCampaign:vi.fn(),sendConsentCampaignBatch:vi.fn(),listConsentCampaigns:vi.fn(),cancelConsentCampaign:vi.fn(),previewConsentCampaignReminders:vi.fn(),prepareConsentReminderRound:vi.fn()}));
const person={id:"child",name:"Sam Beispiel",imageUrl:null},parent={id:"parent",name:"Alex Beispiel",imageUrl:null};
it("keeps recovery-only campaigns cancellable while hiding approval and reminder controls",async()=>{
 const value=queue(true,true);vi.mocked(prepareConsentCampaign).mockResolvedValue({...value,recoveryOnly:true,queue:{...value.queue,items:value.queue.items.map(item=>({...item,email:null}))}});
 vi.mocked(cancelConsentCampaign).mockResolvedValue({ok:true,cancelled:1});
 render(<ConsentCampaignDelivery review={review} selection={["child"]}/>);fireEvent.click(screen.getByRole("button",{name:"Einladungen vorbereiten (1)"}));
 await screen.findByText(/kann derzeit nur geprüft oder abgebrochen/);expect(screen.queryByRole("button",{name:"Versand freigeben"})).not.toBeInTheDocument();expect(screen.getByRole("button",{name:"Jetzt bis zu 1 Einladungen senden"})).toBeDisabled();expect(screen.queryByText("alex@example.invalid")).not.toBeInTheDocument();
 fireEvent.click(screen.getByText("Unversendete Einladungen abbrechen"));fireEvent.click(screen.getByRole("switch",{name:"Ich möchte die noch unversendeten Einladungen dieser Vorbereitung verwerfen."}));fireEvent.click(screen.getByRole("button",{name:"Unversendete Einladungen jetzt abbrechen"}));await screen.findByText(/1 unversendete Einladungen wurden abgebrochen/);expect(sendConsentCampaignBatch).not.toHaveBeenCalled();
});
it("reuses the approval request key after an interrupted response",async()=>{
 vi.mocked(prepareConsentCampaign).mockResolvedValue(queue());vi.mocked(approveConsentCampaign).mockRejectedValueOnce(Error("private")).mockResolvedValue(queue(true));
 render(<ConsentCampaignDelivery review={review} selection={["child"]}/>);fireEvent.click(screen.getByRole("button",{name:"Einladungen vorbereiten (1)"}));await screen.findByText("alex@example.invalid");
 const confirm=()=>{fireEvent.click(screen.getByRole("switch",{name:"Ich habe die aufgeführten Empfänger geprüft und möchte diese Einladungen freigeben."}));fireEvent.click(screen.getByRole("button",{name:"Versand freigeben"}));};
 confirm();await screen.findByRole("alert");expect(screen.queryByText("alex@example.invalid")).not.toBeInTheDocument();vi.mocked(readConsentCampaignQueue).mockResolvedValue(queue());fireEvent.click(screen.getByRole("button",{name:"Prüfstand erneut laden"}));await screen.findByText("alex@example.invalid");confirm();await screen.findByText(/Diese Empfängerliste ist für 30 Minuten freigegeben/);
 const calls=vi.mocked(approveConsentCampaign).mock.calls;expect(calls[0][0].requestKey).toMatch(/^[a-f0-9-]{36}$/);expect(calls[1][0].requestKey).toBe(calls[0][0].requestKey);
});
const review={fingerprint:"a".repeat(64),templateVersionId:"policy",wordingHash:"b".repeat(64),subjectCount:1,ready:1,held:0,rows:[{subject:person,responder:parent,email:"alex@example.invalid",state:"READY" as const,reason:null}]};
const queue=(reviewed=false,sendingEnabled=true)=>({ok:true as const,campaignKey:"ad14d8c2-3523-45eb-91fc-8bc44cb113ba",recoveryOnly:false,canReadAudit:true,sendingEnabled,queue:{fingerprint:"c".repeat(64),items:[{id:"delivery",providerCheckState:null,providerCheckReason:null,isReminder:false,attempts:0,state:"PREPARED",subject:person,responder:parent,email:"alex@example.invalid",expiresAt:"2026-12-22T12:00:00Z",reviewed}]}});
afterEach(()=>{cleanup();vi.clearAllMocks();});
it("prepares without approving or sending then requires confirmation and a separate send click",async()=>{
 vi.mocked(prepareConsentCampaign).mockResolvedValue(queue());vi.mocked(approveConsentCampaign).mockResolvedValue(queue(true));vi.mocked(sendConsentCampaignBatch).mockResolvedValue({...queue(true),processed:1});
 render(<ConsentCampaignDelivery review={review} selection={["child"]}/>);
 fireEvent.click(screen.getByRole("button",{name:"Einladungen vorbereiten (1)"}));
 await screen.findByText("alex@example.invalid");expect(approveConsentCampaign).not.toHaveBeenCalled();expect(sendConsentCampaignBatch).not.toHaveBeenCalled();
 expect(screen.getByRole("button",{name:"Versand freigeben"})).toBeDisabled();
 fireEvent.click(screen.getByRole("switch",{name:"Ich habe die aufgeführten Empfänger geprüft und möchte diese Einladungen freigeben."}));fireEvent.click(screen.getByRole("button",{name:"Versand freigeben"}));
 await screen.findByText(/Diese Empfängerliste ist für 30 Minuten freigegeben/);expect(sendConsentCampaignBatch).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole("button",{name:"Jetzt bis zu 1 Einladungen senden"}));
 await vi.waitFor(()=>expect(sendConsentCampaignBatch).toHaveBeenCalledWith({campaignKey:queue().campaignKey,expectedFingerprint:"c".repeat(64)}));
});
it("retries preparation with the same idempotency campaign key after an uncertain response",async()=>{
 vi.mocked(prepareConsentCampaign).mockRejectedValueOnce(Error("private")).mockResolvedValue(queue());
 render(<ConsentCampaignDelivery review={review} selection={["child"]}/>);
 fireEvent.click(screen.getByRole("button",{name:"Einladungen vorbereiten (1)"}));await screen.findByRole("alert");
 fireEvent.click(screen.getByRole("button",{name:"Einladungen vorbereiten (1)"}));await screen.findByText("alex@example.invalid");
 expect(vi.mocked(prepareConsentCampaign).mock.calls[0][0].campaignKey).toBe(vi.mocked(prepareConsentCampaign).mock.calls[1][0].campaignKey);
});
it("cannot send when delivery is disabled even with a reviewed queue",async()=>{
 vi.mocked(prepareConsentCampaign).mockResolvedValue(queue(true,false));
 render(<ConsentCampaignDelivery review={review} selection={["child"]}/>);
 fireEvent.click(screen.getByRole("button",{name:"Einladungen vorbereiten (1)"}));await screen.findByText("Der Versand ist noch nicht aktiviert.");
 expect(screen.getByRole("button",{name:"Jetzt bis zu 1 Einladungen senden"})).toBeDisabled();expect(sendConsentCampaignBatch).not.toHaveBeenCalled();
});

it("requires a separate confirmation to cancel and never sends the discarded preparation",async()=>{
 vi.mocked(prepareConsentCampaign).mockResolvedValue(queue());vi.mocked(cancelConsentCampaign).mockResolvedValue({ok:true,cancelled:1});
 render(<ConsentCampaignDelivery review={review} selection={["child"]}/>);
 fireEvent.click(screen.getByRole("button",{name:"Einladungen vorbereiten (1)"}));await screen.findByText("alex@example.invalid");
 fireEvent.click(screen.getByText("Unversendete Einladungen abbrechen"));
 expect(screen.getByRole("button",{name:"Unversendete Einladungen jetzt abbrechen"})).toBeDisabled();
 fireEvent.click(screen.getByRole("switch",{name:"Ich möchte die noch unversendeten Einladungen dieser Vorbereitung verwerfen."}));
 fireEvent.click(screen.getByRole("button",{name:"Unversendete Einladungen jetzt abbrechen"}));
 await screen.findByText(/1 unversendete Einladungen wurden abgebrochen/);
 expect(cancelConsentCampaign).toHaveBeenCalledWith({campaignKey:queue().campaignKey,expectedFingerprint:"c".repeat(64),confirmed:true});expect(sendConsentCampaignBatch).not.toHaveBeenCalled();
});

it("shows provider-blocked reminders without sending again",async()=>{
 const value=queue();vi.mocked(prepareConsentCampaign).mockResolvedValue({...value,queue:{...value.queue,items:value.queue.items.map(item=>({...item,isReminder:true,state:"HELD",providerCheckState:"BLOCKED",providerCheckReason:"PROVIDER_SUPPRESSED"}))}});
 render(<ConsentCampaignDelivery review={review} selection={["child"]}/>);fireEvent.click(screen.getByRole("button",{name:"Einladungen vorbereiten (1)"}));
 await screen.findByText("Der Kontakt wird wegen einer Zustellsperre oder fehlgeschlagenen Zustellung nicht erneut angeschrieben.");expect(sendConsentCampaignBatch).not.toHaveBeenCalled();
});
it("explains unknown provider status without an automatic send retry",async()=>{
 const value=queue();vi.mocked(prepareConsentCampaign).mockResolvedValue({...value,queue:{...value.queue,items:value.queue.items.map(item=>({...item,isReminder:true,providerCheckState:"UNKNOWN",providerCheckReason:"PROVIDER_UNAVAILABLE"}))}});
 render(<ConsentCampaignDelivery review={review} selection={["child"]}/>);fireEvent.click(screen.getByRole("button",{name:"Einladungen vorbereiten (1)"}));
 await screen.findByText("Die Zustellung konnte nicht sicher geprüft werden. Es wurde keine weitere E-Mail gesendet. Bitte später erneut versuchen.");expect(sendConsentCampaignBatch).not.toHaveBeenCalled();
});


it("renews approval only for the pending sibling when the other subject already answered",async()=>{
 const value=queue(),first={...value.queue.items[0],state:"ANSWERED",reviewed:false},second={...value.queue.items[0],id:"sibling",subject:{...person,id:"sibling",name:"Synthetic Sibling"}};
 const mixed={...value,queue:{...value.queue,items:[first,second]}};
 vi.mocked(prepareConsentCampaign).mockResolvedValue(mixed);
 vi.mocked(approveConsentCampaign).mockResolvedValue({...mixed,queue:{...mixed.queue,items:[first,{...second,reviewed:true}]}});
 vi.mocked(sendConsentCampaignBatch).mockResolvedValue({...mixed,processed:1});
 render(<ConsentCampaignDelivery review={review} selection={["child"]}/>);
 fireEvent.click(screen.getByRole("button",{name:"Einladungen vorbereiten (1)"}));
 await screen.findByText("Antwort erfasst · kein weiterer Versand");
 expect(screen.getByRole("button",{name:"Versand freigeben"})).toBeDisabled();
 expect(screen.getByRole("button",{name:"Jetzt bis zu 1 Einladungen senden"})).toBeDisabled();
 fireEvent.click(screen.getByRole("switch",{name:"Ich habe die aufgeführten Empfänger geprüft und möchte diese Einladungen freigeben."}));
 fireEvent.click(screen.getByRole("button",{name:"Versand freigeben"}));
 await screen.findByText(/Diese Empfängerliste ist für 30 Minuten freigegeben/);
 expect(sendConsentCampaignBatch).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole("button",{name:"Jetzt bis zu 1 Einladungen senden"}));
 await vi.waitFor(()=>expect(sendConsentCampaignBatch).toHaveBeenCalledTimes(1));
});
it("generic held rows and answered-only preparations are not approvable",async()=>{
 for(const state of ["HELD","ANSWERED"]){
  const value=queue(),held={...value.queue.items[0],state,reviewed:false},pending={...value.queue.items[0],id:"other",subject:{...person,id:"other"},reviewed:true};
  vi.mocked(prepareConsentCampaign).mockResolvedValue({...value,queue:{...value.queue,items:state==="HELD"?[held,pending]:[held]}});
  render(<ConsentCampaignDelivery review={review} selection={["child"]}/>);
  fireEvent.click(screen.getByRole("button",{name:"Einladungen vorbereiten (1)"}));
  await screen.findByText(state==="HELD"?"Zurückgestellt":"Antwort erfasst · kein weiterer Versand");
  expect(screen.queryByRole("button",{name:"Versand freigeben"})).not.toBeInTheDocument();
  expect(screen.getByRole("button",{name:"Jetzt bis zu "+(state==="HELD"?1:0)+" Einladungen senden"})).toBeDisabled();
  cleanup();
 }
 expect(sendConsentCampaignBatch).not.toHaveBeenCalled();
});

it("removes private recipients and invalidates confirmation after a refused queue refresh",async()=>{
 vi.mocked(prepareConsentCampaign).mockResolvedValue(queue(true));
 vi.mocked(readConsentCampaignQueue).mockResolvedValueOnce({ok:false}).mockResolvedValueOnce(queue());
 render(<ConsentCampaignDelivery review={review} selection={["child"]}/>);
 fireEvent.click(screen.getByRole("button",{name:"Einladungen vorbereiten (1)"}));
 await screen.findByText("alex@example.invalid");
 fireEvent.click(screen.getByRole("button",{name:"Prüfstand aktualisieren"}));await screen.findByRole("alert");
 expect(screen.queryByText("alex@example.invalid")).not.toBeInTheDocument();
 expect(screen.queryByRole("button",{name:/Einladungen senden/})).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole("button",{name:"Prüfstand erneut laden"}));await screen.findByText("alex@example.invalid");
 expect(screen.getByRole("button",{name:"Versand freigeben"})).toBeDisabled();
});
it("clears stale private records if recent preparation access is refused",async()=>{
 vi.mocked(prepareConsentCampaign).mockResolvedValue(queue());
 vi.mocked(listConsentCampaigns).mockResolvedValue({ok:false});
 render(<ConsentCampaignDelivery review={review} selection={["child"]}/>);
 fireEvent.click(screen.getByRole("button",{name:"Einladungen vorbereiten (1)"}));await screen.findByText("alex@example.invalid");
 fireEvent.click(screen.getByRole("button",{name:"Letzte Vorbereitungen laden"}));await screen.findByRole("alert");
 expect(screen.queryByText("alex@example.invalid")).not.toBeInTheDocument();
 expect(sendConsentCampaignBatch).not.toHaveBeenCalled();
});
