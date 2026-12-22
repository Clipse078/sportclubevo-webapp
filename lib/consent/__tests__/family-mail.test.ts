import {expect,it} from "vitest";
import {dispatchMail,personalBody,swissExpiry} from "../dispatch-mail";
it("keeps tokens in the CTA and escapes recipients",()=>{
 const origin="https://club.example",url=origin+"/public/consent/club#token=secret";
 const html=dispatchMail("Club & Co","/logo.png",origin,"Hallo\n"+url+"\nBitte nicht weiterleiten.",url,"<Sam>");
 expect(html.split("secret")).toHaveLength(2);
 expect(html).toContain('href="'+url+'"');
 expect(html).toContain("&lt;Sam&gt;");
 expect(html).toContain("Bitte nicht weiterleiten.");
 expect(personalBody("Guten Tag\nText","Alex")).toBe("Guten Tag Alex\nText");
 expect(swissExpiry(new Date("2027-07-01T10:00:00Z"))).toContain("12:00");
 expect(swissExpiry(new Date("2027-01-01T10:00:00Z"))).toContain("11:00");
});