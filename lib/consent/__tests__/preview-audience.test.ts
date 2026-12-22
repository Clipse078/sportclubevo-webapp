import {describe,expect,it} from "vitest";
import {consentPreviewAudience,consentPreviewAuthorityOutcome,consentPreviewExample,consentPreviewPath} from "../preview-audience";
import {audienceIntro,dispatchMail} from "../dispatch-mail";

describe("shared fictional consent preview",()=>{
  const valid = {authorityConfirmed:true,intentConfirmed:true,knownObjection:"NO"} as const;
  it("preserves the member or parent binding from each test email into the same form",()=>{
    for(const audience of ["Mitglied","Eltern"] as const){
      const url=new URL(consentPreviewPath(audience),"https://club.example");
      expect(url.pathname+url.search).toBe("/dashboard/mitglieder?datenschutz=vorlage");
      expect(consentPreviewAudience(url.hash)).toBe(audience);
      const sample=consentPreviewExample(audience);
      expect(sample.responderName).toBe("Alex Beispiel");
      expect(sample.subjectName).toBe(audience==="Mitglied"?"Alex Beispiel":"Sam Beispiel");
      expect(consentPreviewAuthorityOutcome(audience,{...valid,basis:sample.basis})).toBe("ACCEPTED");
      expect(consentPreviewAuthorityOutcome(audience,{...valid,basis:sample.basis==="SELF"?"GUARDIAN":"SELF"})).toBe("REVIEW_REQUIRED");
      expect(consentPreviewAuthorityOutcome(audience,{...valid,basis:sample.basis,knownObjection:"YES"})).toBe("REVIEW_REQUIRED");
      expect(consentPreviewAuthorityOutcome(audience,{...valid,basis:sample.basis,authorityConfirmed:false})).toBe("REVIEW_REQUIRED");
      expect(consentPreviewAuthorityOutcome(audience,{...valid,basis:sample.basis,intentConfirmed:false})).toBe("REVIEW_REQUIRED");
    }
    expect(consentPreviewAudience("#other")).toBeNull();
    expect(consentPreviewAudience("")).toBeNull();
  });
  it("renders two introduction mails with the same CTA and no real member records",()=>{
    const text="Guten Tag\n\nBitte teilen Sie uns mit, ob wir Bilder und Videos von Ihnen oder Ihrem Kind auf unserer Website, in sozialen Medien und in gedruckten Vereinspublikationen verwenden dürfen.";
    for(const audience of ["Mitglied","Eltern"] as const){
      const url="https://club.example"+consentPreviewPath(audience);
      const body=audienceIntro(text,"Alex",audience==="Mitglied")+"\n"+url;
      const html=dispatchMail("Club",null,"https://club.example",body,url,consentPreviewExample(audience).subjectName,true);
      expect(html).toContain(audience==="Mitglied"?"von Ihnen":"Ihres Kindes");
      expect(html).toContain("Vorschau öffnen");
      expect(html).toContain(url.replace("&","&amp;"));
    }
  });
});
