import { expect,it } from "vitest";
import { sponsorEmailHtml } from "../sponsor-email-html";
it("uses a trusted crest and treats composer markup as plain text",()=>{
  const html=sponsorEmailHtml("Guten Tag\n<img src='fake'> & Test");
  expect(html).toContain('https://fcallschwil.sportclubevo.com/images/logos/fc-allschwil.png');
  expect(html.match(/<img /g)).toHaveLength(1);
  expect(html).toContain("Guten Tag<br>&lt;img src='fake'&gt; &amp; Test");
});
