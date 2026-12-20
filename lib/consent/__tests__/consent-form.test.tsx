// @vitest-environment jsdom
import {afterEach,it,expect,vi} from "vitest";
import {render,screen,within,fireEvent,cleanup,act} from "@testing-library/react";
import {ConsentForm,type VerifiedConsentFormView} from "@/components/consent/ConsentForm";
import {consentPublicFlowTransport} from "@/lib/consent/public-flow-transport";
import {CONSENT_CATEGORIES} from "@/lib/consent/categories";
afterEach(()=>{cleanup();vi.useRealTimers();vi.unstubAllGlobals();});
it.each([false,true])("bundled media choice preserves explicit denial or withdrawal (withdrawal=%s)",async(withdrawalOnly)=>{
 const submit=vi.fn().mockResolvedValue({ok:true});
 const context=view({withdrawalOnly});context.wording={...context.wording,choiceMode:"CLUB_MEDIA"};
 render(<ConsentForm state="VERIFIED" view={context} submit={submit}/>);
 expect(screen.queryAllByRole("radio",{checked:true})).toHaveLength(0);
 expect(screen.getByRole("button",{name:"Auswahl prüfen"})).toBeDisabled();
 if(withdrawalOnly){
  expect(screen.queryByText("Bitte wählen Sie Ja oder Nein. Es ist nichts vorausgewählt.")).toBeNull();
  fireEvent.click(screen.getByRole("radio",{name:"Unverändert lassen",exact:true}));
  expect(screen.getByRole("button",{name:"Auswahl prüfen"})).toBeDisabled();
 }
 fireEvent.click(screen.getByRole("radio",{name:withdrawalOnly?"Widerrufen":"Nein, ich stimme nicht zu.",exact:true}));
 review();expect(submit).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole("button",{name:withdrawalOnly?"Ausgewählte Freigaben widerrufen":"Entscheidungen speichern"}));
 await screen.findByText("Ihre Antworten wurden gespeichert.");
 const selections=submit.mock.calls[0][0].selections;
 expect(selections.length).toBeGreaterThan(0);
 expect(selections.every((selection:{decision:string})=>selection.decision===(withdrawalOnly?"WITHDRAWN":"DENIED"))).toBe(true);
 expect(submit).toHaveBeenCalledTimes(1);
});
const view=(patch:Partial<VerifiedConsentFormView>={}):VerifiedConsentFormView=>({
 sessionKey:"synthetic-session-a",wordingHash:"a".repeat(64),tenantName:"Synthetic Club",expiresAt:new Date(Date.now()+600000).toISOString(),
 subject:{name:"Synthetic Child"},responder:{name:"Synthetic Guardian"},withdrawalOnly:false,
 wording:{locale:"de",title:"Medienfreigaben",introduction:"Synthetic approved introduction",controller:"Synthetic Controller",withdrawalInstructions:"Synthetic approved withdrawal",privacyNotice:"Synthetic approved privacy",purposes:CONSENT_CATEGORIES.map(category=>({category,label:category,description:"Exact approved wording: "+category}))},...patch,
});
function answerAll(answer="Nicht zustimmen"){
 for(const group of CONSENT_CATEGORIES.map(category=>screen.getByRole("group",{name:category,exact:true})))fireEvent.click(within(group).getByRole("radio",{name:answer,exact:true}));
}
function review(){fireEvent.click(screen.getByRole("button",{name:"Auswahl prüfen",exact:true}));}
it("rapid save activation shares one in-flight request and retries a lost response with the same key",async()=>{
 let reject!:(error:Error)=>void;
 const submit=vi.fn().mockImplementationOnce(()=>new Promise((_resolve,fail)=>{reject=fail;})).mockResolvedValueOnce({ok:true});
 render(<ConsentForm state="VERIFIED" view={view()} submit={submit}/>);
 answerAll();review();
 const save=screen.getByRole("button",{name:"Entscheidungen speichern"});
 fireEvent.click(save);fireEvent.click(save);
 expect(submit).toHaveBeenCalledTimes(1);
 expect(save).toBeDisabled();
 await act(async()=>reject(Error("response lost after server commit")));
 await screen.findByRole("alert");
 expect(screen.queryByText("response lost after server commit")).toBeNull();
 fireEvent.click(screen.getByRole("button",{name:"Entscheidungen speichern"}));
 await screen.findByText("Ihre Antworten wurden gespeichert.");
 expect(submit).toHaveBeenCalledTimes(2);
 expect(submit.mock.calls[1][0]).toEqual(submit.mock.calls[0][0]);
});
it("hides private identities and controls before verification or when unavailable",()=>{
 const rendered=render(<ConsentForm state="VERIFICATION_REQUIRED"/>);
 expect(screen.getByText("Berechtigung bestätigen")).toBeTruthy();expect(screen.queryByRole("radio")).toBeNull();
 rendered.rerender(<ConsentForm state="UNAVAILABLE"/>);expect(screen.getByText("Freigabelink nicht verfügbar")).toBeTruthy();expect(screen.queryByText("Synthetic Child")).toBeNull();
});
it("shows nine independent exact-wording purposes with no preselected answer",()=>{
 render(<ConsentForm state="VERIFIED" view={view()} submit={vi.fn()}/>);
 expect(CONSENT_CATEGORIES.map(category=>screen.getByRole("group",{name:category,exact:true}))).toHaveLength(9);expect(screen.getAllByRole("radio")).toHaveLength(18);
 expect(screen.getAllByRole("radio").every(radio=>!(radio as HTMLInputElement).checked)).toBe(true);
 expect(screen.getByRole("button",{name:"Auswahl prüfen"})).toBeDisabled();
 expect(screen.getByText("Exact approved wording: SPONSOR_ADVERTISING")).toBeTruthy();
 fireEvent.click(screen.getAllByRole("radio",{name:"Nicht zustimmen",exact:true})[0]);expect(screen.getByRole("button",{name:"Auswahl prüfen"})).toBeDisabled();
});
it("reviews explicit denials before submitting the exact purpose set without client identity fields",async()=>{
 const submit=vi.fn().mockResolvedValue({ok:true});
 render(<ConsentForm state="VERIFIED" view={view()} submit={submit}/>);answerAll();review();
 expect(submit).not.toHaveBeenCalled();expect(screen.getAllByText("Nicht zustimmen")).toHaveLength(9);
 fireEvent.click(screen.getByRole("button",{name:"Entscheidungen speichern"}));
 await screen.findByText("Ihre Antworten wurden gespeichert.");
 const body=submit.mock.calls[0][0];expect(Object.keys(body).sort()).toEqual(["requestKey","selections"]);
 expect(body.selections).toHaveLength(9);expect(body.selections.every((answer:{decision:string})=>answer.decision==="DENIED")).toBe(true);
 expect(screen.queryByText("Synthetic Child")).toBeNull();
});
it("returning from review preserves choices without recording them",()=>{
 const submit=vi.fn();render(<ConsentForm state="VERIFIED" view={view()} submit={submit}/>);
 answerAll();review();fireEvent.click(screen.getByRole("button",{name:"Auswahl ändern"}));
 expect(screen.getAllByRole("radio",{checked:true})).toHaveLength(9);expect(submit).not.toHaveBeenCalled();
});
it("retry preserves answers and the request key after a network failure",async()=>{
 const submit=vi.fn().mockRejectedValueOnce(Error("private backend details")).mockResolvedValueOnce({ok:true});
 render(<ConsentForm state="VERIFIED" view={view()} submit={submit}/>);answerAll();review();
 fireEvent.click(screen.getByRole("button",{name:"Entscheidungen speichern"}));await screen.findByRole("alert");
 expect(screen.queryByText("private backend details")).toBeNull();
 fireEvent.click(screen.getByRole("button",{name:"Entscheidungen speichern"}));await screen.findByText("Ihre Antworten wurden gespeichert.");
 expect(submit.mock.calls[0][0]).toEqual(submit.mock.calls[1][0]);
});
it("editing after a failed save generates a new request key for the changed answer set",async()=>{
 const submit=vi.fn().mockResolvedValueOnce({ok:false,reason:"retry"}).mockResolvedValueOnce({ok:true});
 render(<ConsentForm state="VERIFIED" view={view()} submit={submit}/>);answerAll();review();
 fireEvent.click(screen.getByRole("button",{name:"Entscheidungen speichern"}));await screen.findByRole("alert");
 fireEvent.click(screen.getByRole("button",{name:"Auswahl ändern"}));fireEvent.click(screen.getAllByRole("radio",{name:"Zustimmen",exact:true})[0]);review();
 fireEvent.click(screen.getByRole("button",{name:"Entscheidungen speichern"}));await screen.findByText("Ihre Antworten wurden gespeichert.");
 expect(submit.mock.calls[0][0].requestKey).not.toEqual(submit.mock.calls[1][0].requestKey);
});
it("expiry removes protected form content and prevents submission",()=>{
 vi.useFakeTimers();const context=view({expiresAt:new Date(Date.now()+1000).toISOString()});
 render(<ConsentForm state="VERIFIED" view={context} submit={vi.fn()}/>);
 act(()=>vi.advanceTimersByTime(1001));
 expect(screen.getByText("Freigabelink nicht verfügbar")).toBeTruthy();expect(screen.queryByText("Synthetic Child")).toBeNull();expect(screen.queryByRole("radio")).toBeNull();
});
it("expired or revoked save responses replace the form with a private-data-free state",async()=>{
 const submit=vi.fn().mockResolvedValue({ok:false,reason:"expired"});render(<ConsentForm state="VERIFIED" view={view()} submit={submit}/>);
 answerAll();review();fireEvent.click(screen.getByRole("button",{name:"Entscheidungen speichern"}));
 await screen.findByText("Freigabelink nicht verfügbar");expect(screen.queryByText("Synthetic Child")).toBeNull();
});
it("switching verification sessions clears answers and ignores an old pending result",async()=>{
 let finish!:(result:{ok:true})=>void;const submit=vi.fn(()=>new Promise<{ok:true}>(resolve=>{finish=resolve;}));
 const rendered=render(<ConsentForm state="VERIFIED" view={view()} submit={submit}/>);answerAll();review();
 fireEvent.click(screen.getByRole("button",{name:"Entscheidungen speichern"}));
 rendered.rerender(<ConsentForm state="VERIFIED" view={view({sessionKey:"synthetic-session-b",subject:{name:"Other Synthetic Child"}})} submit={submit}/>);
 await act(async()=>finish({ok:true}));
 expect(screen.getByText("Other Synthetic Child")).toBeTruthy();expect(screen.queryByText("Ihre Antworten wurden gespeichert.")).toBeNull();
 expect(screen.queryAllByRole("radio",{checked:true})).toHaveLength(0);
});
it("retirement resets a pending refusal in the same session and requires a fresh withdrawal",async()=>{
 const current=view();
 current.wording={...current.wording,choiceMode:"CLUB_MEDIA"};
 let finish!:(result:{ok:true})=>void;
 const submit=vi.fn().mockImplementationOnce(()=>new Promise<{ok:true}>(resolve=>{finish=resolve;})).mockResolvedValueOnce({ok:true});
 const rendered=render(<ConsentForm state="VERIFIED" view={current} submit={submit}/>);
 fireEvent.click(screen.getByRole("radio",{name:"Nein, ich stimme nicht zu.",exact:true}));
 review();
 fireEvent.click(screen.getByRole("button",{name:"Entscheidungen speichern"}));
 expect(submit).toHaveBeenCalledTimes(1);
 rendered.rerender(<ConsentForm state="VERIFIED" view={{...current,withdrawalOnly:true}} submit={submit}/>);
 await act(async()=>finish({ok:true}));
 expect(screen.queryByText("Ihre Antworten wurden gespeichert.")).toBeNull();
 expect(screen.queryAllByRole("radio",{checked:true})).toHaveLength(0);
 expect(screen.getByRole("button",{name:"Auswahl prüfen"})).toBeDisabled();
 fireEvent.click(screen.getByRole("radio",{name:"Widerrufen",exact:true}));
 review();
 fireEvent.click(screen.getByRole("button",{name:"Ausgewählte Freigaben widerrufen"}));
 await screen.findByText("Ihre Antworten wurden gespeichert.");
 expect(submit).toHaveBeenCalledTimes(2);
 const [refusal,withdrawal]=submit.mock.calls.map(([answers])=>answers);
 expect(withdrawal.requestKey).not.toBe(refusal.requestKey);
 expect(withdrawal.selections).toEqual(CONSENT_CATEGORIES.filter(category=>
  !["NAME_PUBLICATION","INTERNAL_PUBLICATIONS","SPONSOR_ADVERTISING"].includes(category)
 ).map(category=>({category,decision:"WITHDRAWN"})));
});
it("withdrawal-only forms never create grants and omit explicitly unchanged purposes",async()=>{
 const submit=vi.fn().mockResolvedValue({ok:true});render(<ConsentForm state="VERIFIED" view={view({withdrawalOnly:true})} submit={submit}/>);
 expect(screen.queryByRole("radio",{name:"Zustimmen",exact:true})).toBeNull();answerAll("Unverändert lassen");
 expect(screen.getByRole("button",{name:"Auswahl prüfen"})).toBeDisabled();
 fireEvent.click(screen.getAllByRole("radio",{name:"Widerrufen",exact:true})[0]);review();
 fireEvent.click(screen.getByRole("button",{name:"Ausgewählte Freigaben widerrufen"}));await screen.findByText("Ihre Antworten wurden gespeichert.");
 expect(submit.mock.calls[0][0].selections).toEqual([{category:CONSENT_CATEGORIES[0],decision:"WITHDRAWN"}]);
});
it("malformed or incomplete wording cannot display a partial consent form",()=>{
 const context=view();context.wording.purposes=context.wording.purposes.slice(0,8);
 render(<ConsentForm state="VERIFIED" view={context} submit={vi.fn()}/>);
 expect(screen.queryByRole("radio")).toBeNull();expect(screen.queryByText("Synthetic Child")).toBeNull();
});
it.each([false,true])("removes the private review after a terminal refusal or withdrawal response (withdrawal=%s)",async withdrawalOnly=>{
 const fetch=vi.fn().mockResolvedValue({ok:false,status:403,json:async()=>({ok:false,reason:"unavailable"})});
 vi.stubGlobal("fetch",fetch);
 const transport=consentPublicFlowTransport("/api/public/consent/tenant","a".repeat(43));
 const context=view({withdrawalOnly});
 context.wording={...context.wording,choiceMode:"CLUB_MEDIA"};
 render(<ConsentForm state="VERIFIED" view={context} submit={transport.submit}/>);
 fireEvent.click(screen.getByRole("radio",{name:withdrawalOnly?"Widerrufen":"Nein, ich stimme nicht zu.",exact:true}));
 review();
 expect(screen.getByText("Synthetic Child")).toBeTruthy();
 fireEvent.click(screen.getByRole("button",{name:withdrawalOnly?"Ausgewählte Freigaben widerrufen":"Entscheidungen speichern"}));
 await screen.findByText("Freigabelink nicht verfügbar");
 expect(fetch).toHaveBeenCalledTimes(1);
 expect(screen.queryByText("Synthetic Child")).toBeNull();
 expect(screen.queryByText(/Synthetic Guardian/)).toBeNull();
 expect(screen.queryByRole("button")).toBeNull();
 expect(screen.queryByRole("alert")).toBeNull();
});

it("allows a returning signatory to review and withdraw a combined grant",async()=>{
 const submit=vi.fn().mockResolvedValue({ok:true});
 const context=view({withdrawalOnly:false});context.wording={...context.wording,choiceMode:"CLUB_MEDIA"};
 render(<ConsentForm state="VERIFIED" view={{...context,currentAnswer:"GRANTED"}} submit={submit}/>);
 expect(screen.getByText(/Ihre bisherige Entscheidung/)).toBeTruthy();
 expect(screen.queryAllByRole("radio",{checked:true})).toHaveLength(0);
 fireEvent.click(screen.getByRole("radio",{name:"Widerrufen",exact:true}));
 review();expect(submit).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole("button",{name:"Freigabe widerrufen"}));
 await screen.findByText("Ihre Antworten wurden gespeichert.");
 expect(submit.mock.calls[0][0].selections).toHaveLength(6);
 expect(submit.mock.calls[0][0].selections.every((s:{decision:string})=>s.decision==="WITHDRAWN")).toBe(true);
});

it.each(["Alex Muster","Mia Muster"])("emphasises the subject when %s responds",name=>{
 const context=view({subject:{name:"Mia Muster"},responder:{name}});
 render(<ConsentForm state="VERIFIED" view={context} submit={vi.fn()}/>);
 const subject=screen.getByRole("group",{name:"Betroffene Person"});
 expect(within(subject).getByText("Mia Muster")).toBeTruthy();
 expect(within(subject).getByText("Diese Erklärung gilt für")).toBeTruthy();
 expect(screen.getByText(/Antwortende Person:/).textContent).toContain(name);
});
