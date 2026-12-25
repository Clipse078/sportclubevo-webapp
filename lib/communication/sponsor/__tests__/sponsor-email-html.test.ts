import { expect,it } from "vitest";
import { sponsorEmailHtml } from "../sponsor-email-html";
const club={key:"fc-allschwil",name:"FC Allschwil",logoUrl:"/images/logos/fc-allschwil.png"};
it("keeps the club readable with gradients disabled and escapes composer markup",()=>{
  const html=sponsorEmailHtml("Guten Tag\n<img src='fake'> & Test",club);
  expect(html).toContain('bgcolor="#fff9f2"');
  expect(html).toContain("linear-gradient");
  expect(html).toContain("#bf602e");
  expect(html).not.toContain("border-radius:50%");
  expect(html).toContain("FC Allschwil");
  expect(html.match(/<img /g)).toHaveLength(3);
  for(const key of ["club","sce","tulip"]) expect(html).toContain("cid:"+key+"-v2@sportclubevo.com");
  expect(html).toContain("Guten Tag<br>&lt;img src='fake'&gt; &amp; Test");
});
it("never borrows another tenant's crest or loads external images",()=>{
  const html=sponsorEmailHtml("Hallo",{...club,key:"other",name:"A & B"});
  expect(html).toContain("A &amp; B");
  expect(html).not.toContain("cid:club");
  expect(html).not.toContain("https:");
  expect(html.match(/<img /g)).toHaveLength(2);
});

it("adds one pair of inline wordmarks without changing the text or regular files",async()=>{
  const {copperDelivery}=await import("../../../email/copper-delivery");
  const file={filename:"note.txt",content:Buffer.from("ok"),contentType:"text/plain"};
  const input={html:"<html><body>Hallo</body></html>",text:"Hallo",attachments:[file]};
  const result=copperDelivery(input);
  expect(result.attachments).toHaveLength(3);
  expect(result.attachments[0]).toBe(file);
  expect(result.text).toBe(input.text);
  expect(result.html).toContain("cid:tulip-v2@sportclubevo.com");
  expect(copperDelivery(result)).toBe(result);
  expect(copperDelivery({html:undefined,attachments:[file]}).attachments).toEqual([file]);
});
