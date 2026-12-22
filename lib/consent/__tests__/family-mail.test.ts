import {expect,it} from "vitest";
import {audienceIntro,dispatchMail,personalBody,swissExpiry} from "../dispatch-mail";
it("keeps tokens in the CTA and escapes recipients",()=>{
 const origin="https://club.example",url=origin+"/public/consent/club#token=secret";
 const html=dispatchMail("Club & Co","/logo.png",origin,"Hallo\n"+url+"\nBitte nicht weiterleiten.",url,"<Sam>");
 expect(html.split("secret")).toHaveLength(2);
 expect(html).toContain('href="'+url+'"');
 expect(html).toContain("&lt;Sam&gt;");
 expect(html).toContain("Bitte nicht weiterleiten.");
 expect(html).toContain('src="https://club.example/images/branding/sportclubevo_logo.png" width="116" height="22"');
 expect(html).toContain('alt="Bereitgestellt von SportClubEvo"');
 expect(html).not.toContain(">Bereitgestellt von SportClubEvo</div>");
 expect(personalBody("Guten Tag\nText","Alex")).toBe("Guten Tag Alex\nText");
 expect(swissExpiry(new Date("2027-07-01T10:00:00Z"))).toContain("12:00");
 expect(swissExpiry(new Date("2027-01-01T10:00:00Z"))).toContain("11:00");
});
it("splits only the standard introduction and retains bespoke copy",()=>{
 const body="Guten Tag\n\nBitte teilen Sie uns mit, ob wir Bilder und Videos von Ihnen oder Ihrem Kind auf unserer Website, in sozialen Medien und in gedruckten Vereinspublikationen verwenden dürfen. Bitte bestätigen Sie dazu Ihre E-Mail-Adresse.";
 expect(audienceIntro(body,"Alex",true)).not.toContain("Kind");
 expect(audienceIntro(body,"Alex",false)).toContain("Ihres Kindes");
 expect(audienceIntro("Eigene Vorlage","Alex",true)).toBe("Eigene Vorlage");
});