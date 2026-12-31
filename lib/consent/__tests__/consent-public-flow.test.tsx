// @vitest-environment jsdom
import {afterEach,it,expect,vi} from "vitest";
import {render,screen,fireEvent,cleanup} from "@testing-library/react";
import {generateKeyPairSync} from "node:crypto";
import {ConsentPublicFlow} from "@/components/consent/ConsentPublicFlow";
import {ConsentDeclaration} from "@/components/consent/ConsentDeclaration";
import {CONSENT_CATEGORIES} from "@/lib/consent/categories";
import {createConsentTemplateVersion} from "@/lib/consent/template-version";
import {authorityPolicyHash,type ConsentAuthorityAnswer} from "@/lib/consent/authority-policy";
import {sealConsentReceipt,verifyConsentReceipt} from "@/lib/consent/receipt-core";
import type {ConsentPublicFlowTransport,PublicConsentState} from "@/lib/consent/public-flow-types";
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
const policy={locale:"de",title:"Synthetic authority",emailNotice:"Synthetic email notice",selfDeclaration:"Synthetic self declaration",guardianDeclaration:"Synthetic guardian declaration",intentDeclaration:"Synthetic intent declaration",reviewNotice:"Synthetic review notice",allowSelfDeclarations:true,allowGuardianDeclarations:true};
const template=createConsentTemplateVersion({tenantId:"tenant",versionId:"v1"},{locale:"de",title:"Synthetic media",introduction:"Synthetic",controller:"Synthetic",privacyNotice:"Synthetic",withdrawalInstructions:"Synthetic",purposes:CONSENT_CATEGORIES.map(category=>({category,label:category,description:"Synthetic exact wording"}))});
const declarationView={sessionKey:"session",expiresAt:new Date(Date.now()+600000).toISOString(),subjectName:"Sam Example",responderName:"Alex Example",basis:"GUARDIAN" as const,policyVersionId:"p1",policyWordingHash:authorityPolicyHash(policy),wording:policy};
function fillDeclaration(){
 fireEvent.click(screen.getByRole("switch",{name:"Synthetic guardian declaration"}));
 fireEvent.click(screen.getByRole("radio",{name:"Nein",exact:true}));
 expect(screen.getByText("Bitte geben Sie Ihren eigenen Vor- und Nachnamen ein, nicht den Namen des Kindes.")).toBeTruthy();
 expect((screen.getByRole("textbox",{name:"Vollständiger Name"}) as HTMLInputElement).value).toBe("");
 fireEvent.change(screen.getByRole("textbox",{name:"Vollständiger Name"}),{target:{value:"Alex Example"}});
 fireEvent.click(screen.getByRole("switch",{name:"Synthetic intent declaration"}));
 fireEvent.click(screen.getByRole("button",{name:"Angaben prüfen"}));
 fireEvent.click(screen.getByRole("button",{name:"Erklärung verbindlich abgeben"}));
}
it("connects email, explicit declaration, independent denials and verifiable receipt",async()=>{
 let state:PublicConsentState={stage:"EMAIL_REQUIRED"},answer:ConsentAuthorityAnswer|undefined;
 const pair=generateKeyPairSync("ed25519");
 const transport:ConsentPublicFlowTransport={
  state:vi.fn(async()=>state),sendCode:vi.fn(async()=>true),verifyCode:vi.fn(async()=>{
   state={stage:"DECLARATION",view:declarationView};return true;
  }),
  declare:vi.fn(async input=>{answer=input.answer;state={stage:"CHOICES",view:{sessionKey:"verified",expiresAt:declarationView.expiresAt,tenantName:"Synthetic Club",subject:{name:"Sam Example"},responder:{name:"Alex Example"},wordingHash:template.wordingHash,wording:template.wording,withdrawalOnly:false}};return {ok:true,outcome:"ACCEPTED"};}),
  submit:vi.fn(async input=>{
   const receipt=sealConsentReceipt({version:1,receiptId:"receipt",tenantId:"tenant",tenantName:"Synthetic Club",subjectPersonId:"sam",subjectName:"Sam Example",actorPersonId:"alex",actorName:"Alex Example",submittedAt:"2026-12-14T12:01:00.000Z",mailboxVerifiedAt:"2026-12-14T12:00:00.000Z",mailboxChallengeId:"challenge",verifiedEmail:"alex@example.invalid",requestKey:input.requestKey,template:{versionId:"v1",wordingHash:template.wordingHash,wording:template.wording},authority:{declarationId:"declaration",policyVersionId:"p1",wordingHash:authorityPolicyHash(policy),wording:policy,answer:answer!},choices:input.selections.map(selection=>({...selection})),audit:{metadataHash:null,retainUntil:null}},"synthetic",pair.privateKey);
   expect(verifyConsentReceipt(receipt,{keyId:"synthetic",publicKey:pair.publicKey},"tenant")).toBe(true);
   return {ok:true,receipt};
  }),
 };
 render(<ConsentPublicFlow transport={transport}/>);
 fireEvent.click(await screen.findByRole("button",{name:"Code anfordern"}));
 fireEvent.change(await screen.findByLabelText("Bestätigungscode"),{target:{value:"123456"}});
 fireEvent.click(screen.getByRole("button",{name:"Code prüfen"}));
 await screen.findByRole("heading",{name:"Synthetic authority"});
 expect(screen.getAllByRole("radio").every(input=>!(input as HTMLInputElement).checked)).toBe(true);
 expect(screen.queryByRole("radio",{name:"Ich bin unsicher",exact:true})).toBeNull();
 expect(screen.getAllByRole("radio")).toHaveLength(2);
 expect(screen.queryByRole("radio",{name:"Für mich selbst"})).toBeNull();
 expect(screen.queryByRole("radio",{name:"Als gesetzliche Vertretung"})).toBeNull();
 fillDeclaration();
 await screen.findByRole("heading",{name:"Synthetic media"});
 for(const radio of screen.getAllByRole("radio",{name:"Nicht zustimmen",exact:true}))fireEvent.click(radio);
 fireEvent.click(screen.getByRole("button",{name:"Auswahl prüfen"}));
 fireEvent.click(screen.getByRole("button",{name:"Entscheidungen speichern"}));
 await screen.findByRole("button",{name:"Bestätigung herunterladen"});
 expect(document.activeElement).toBe(screen.getByRole("heading",{name:"Ihre Bestätigung"}));
 const originalURL=globalThis.URL;
 const createObjectURL=vi.fn().mockImplementationOnce(()=>{throw Error("local download unavailable");}).mockReturnValue("blob:synthetic-receipt");
 const revokeObjectURL=vi.fn();
 vi.stubGlobal("URL",Object.assign(class extends originalURL {},{createObjectURL,revokeObjectURL}));
 const click=vi.spyOn(HTMLAnchorElement.prototype,"click").mockImplementation(()=>{});
 fireEvent.click(screen.getByRole("button",{name:"Bestätigung herunterladen"}));
 expect(screen.getByRole("alert").textContent).toContain("Ihre Entscheidungen sind gespeichert.");
 fireEvent.click(screen.getByRole("button",{name:"Bestätigung herunterladen"}));
 expect(screen.queryByRole("alert")).toBeNull();expect(click).toHaveBeenCalledTimes(1);
 expect(document.querySelector('a[download="consent-receipt.json"]')).toBeNull();
 const blob=createObjectURL.mock.calls[1][0];
 expect(blob).toBeInstanceOf(Blob);
 expect(blob.type).toBe("application/json");
 const downloaded=JSON.parse(await new Promise<string>((resolve,reject)=>{
  const reader=new FileReader();
  reader.onload=()=>resolve(String(reader.result));
  reader.onerror=()=>reject(reader.error);
  reader.readAsText(blob,"utf-8");
 }));
 expect(verifyConsentReceipt(downloaded,{keyId:"synthetic",publicKey:pair.publicKey},"tenant")).toBe(true);
 expect(downloaded.payload.choices).toEqual(CONSENT_CATEGORIES.map(category=>({category,decision:"DENIED"})));
 await vi.waitFor(()=>expect(revokeObjectURL).toHaveBeenCalledWith("blob:synthetic-receipt"),{timeout:2000});
 expect(transport.declare).toHaveBeenCalledTimes(1);expect(transport.submit).toHaveBeenCalledTimes(1);
});
it("unconfirmed representation completes into club review with direct choices only",async()=>{
 const submit=vi.fn<(input:{requestKey:string;answer:ConsentAuthorityAnswer})=>Promise<{ok:true;outcome:"REVIEW_REQUIRED"}>>().mockResolvedValue({ok:true,outcome:"REVIEW_REQUIRED"}),done=vi.fn();
 render(<ConsentDeclaration view={declarationView} submit={submit} onComplete={done}/>);
 fireEvent.click(screen.getByRole("radio",{name:"Ja",exact:true}));
 fireEvent.change(screen.getByRole("textbox",{name:"Vollständiger Name"}),{target:{value:"Alex Example"}});
 fireEvent.click(screen.getByRole("switch",{name:"Synthetic intent declaration"}));
 fireEvent.click(screen.getByRole("button",{name:"Angaben prüfen"}));
 expect(submit).not.toHaveBeenCalled();
 fireEvent.click(screen.getByRole("button",{name:"Erklärung verbindlich abgeben"}));
 await vi.waitFor(()=>expect(done).toHaveBeenCalledWith("REVIEW_REQUIRED"));
 expect(submit.mock.calls[0][0].answer.authorityConfirmed).toBe(false);
 expect(submit.mock.calls[0][0].answer.basis).toBe("GUARDIAN");
 expect(screen.queryByText("WEBSITE_GROUP_PHOTOS")).toBeNull();
});

it("parents can recheck staff review and resume email verification without another declaration or save",async()=>{
 const transport:ConsentPublicFlowTransport={state:vi.fn().mockResolvedValueOnce({stage:"REVIEW_REQUIRED"}).mockResolvedValueOnce({stage:"EMAIL_REQUIRED"}),sendCode:vi.fn(async()=>true),verifyCode:vi.fn(async()=>false),declare:vi.fn(async()=>({ok:false as const})),submit:vi.fn(async()=>({ok:false as const,reason:"unavailable" as const}))};
 render(<ConsentPublicFlow transport={transport}/>);
 fireEvent.click(await screen.findByRole("button",{name:"Status prüfen"}));
 await screen.findByRole("button",{name:"Code anfordern"});
 expect(transport.state).toHaveBeenCalledTimes(2);
 expect(transport.sendCode).not.toHaveBeenCalled();expect(transport.declare).not.toHaveBeenCalled();expect(transport.submit).not.toHaveBeenCalled();
});

it("privacy notice acknowledgment is separate, initially off and required only for the new policy",async()=>{
 const submit=vi.fn<(input:{requestKey:string;answer:ConsentAuthorityAnswer})=>Promise<{ok:true;outcome:"ACCEPTED"}>>().mockResolvedValue({ok:true,outcome:"ACCEPTED"}),done=vi.fn();
 render(<ConsentDeclaration view={{...declarationView,wording:{...policy,privacyNotice:"Synthetic privacy information"}}} submit={submit} onComplete={done}/>);
 const notice=screen.getByRole("switch",{name:"Die Datenschutzhinweise wurden mir bereitgestellt."});
 expect(notice.getAttribute("aria-checked")).toBe("false");
 fireEvent.click(screen.getByRole("switch",{name:"Synthetic guardian declaration"}));
 fireEvent.click(screen.getByRole("radio",{name:"Nein",exact:true}));
 fireEvent.change(screen.getByRole("textbox",{name:"Vollständiger Name"}),{target:{value:"Alex Example"}});
 fireEvent.click(screen.getByRole("switch",{name:"Synthetic intent declaration"}));
 expect((screen.getByRole("button",{name:"Angaben prüfen"}) as HTMLButtonElement).disabled).toBe(true);
 fireEvent.click(notice);fireEvent.click(screen.getByRole("button",{name:"Angaben prüfen"}));
 fireEvent.click(screen.getByRole("button",{name:"Erklärung verbindlich abgeben"}));
 await vi.waitFor(()=>expect(submit).toHaveBeenCalledTimes(1));
 expect(submit.mock.calls[0]?.[0]).toMatchObject({answer:{privacyNoticeAcknowledged:true}});
});

it("member declaration fixes SELF from the bound invitation and never offers parental authority",async()=>{
 const submit=vi.fn<(input:{requestKey:string;answer:ConsentAuthorityAnswer})=>Promise<{ok:true;outcome:"ACCEPTED"}>>().mockResolvedValue({ok:true,outcome:"ACCEPTED"}),done=vi.fn();
 render(<ConsentDeclaration view={{...declarationView,basis:"SELF",subjectName:"Alex Example"}} submit={submit} onComplete={done}/>);
 expect(screen.getByText("Mitglied · Eigene Erklärung")).toBeTruthy();
 expect(screen.queryByRole("radio",{name:"Für mich selbst"})).toBeNull();
 expect(screen.queryByRole("radio",{name:"Als gesetzliche Vertretung"})).toBeNull();
 expect(screen.queryByRole("switch",{name:"Synthetic guardian declaration"})).toBeNull();
 const authority=screen.getByRole("switch",{name:"Synthetic self declaration"});
 expect(authority.getAttribute("aria-checked")).toBe("false");
 fireEvent.click(authority);
 fireEvent.click(screen.getByRole("radio",{name:"Nein",exact:true}));
 fireEvent.change(screen.getByRole("textbox",{name:"Vollständiger Name"}),{target:{value:"Alex Example"}});
 fireEvent.click(screen.getByRole("switch",{name:"Synthetic intent declaration"}));
 fireEvent.click(screen.getByRole("button",{name:"Angaben prüfen"}));
 fireEvent.click(screen.getByRole("button",{name:"Erklärung verbindlich abgeben"}));
 await vi.waitFor(()=>expect(submit).toHaveBeenCalledTimes(1));
 expect(submit.mock.calls[0][0].answer).toMatchObject({basis:"SELF",authorityConfirmed:true});
});
