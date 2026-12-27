import {it,expect,vi,beforeEach} from "vitest";
import {changeModuleSender,checkModuleSender,senderDns} from "../module-sender";
import {sponsorEmailHtml} from "../sponsor/sponsor-email-html";
const m=vi.hoisted(()=>({dns:vi.fn(),provider:vi.fn(),read:vi.fn(),write:vi.fn()}));
vi.mock("node:dns/promises",()=>({Resolver:class {resolveTxt=m.dns}}));
vi.mock("@/lib/db/prisma",()=>({prisma:{tenantModuleSender:{findUnique:m.read},$transaction:m.write}}));
vi.mock("@/lib/email/mailer",()=>({getSenderDomainAuthorization:m.provider}));
vi.mock("../email-sender-service",()=>({validateTenantEmailSenderInput:vi.fn()}));
vi.mock("@/lib/audit/audit-record",()=>({writeAuditRecord:vi.fn()}));
const row={emailAddress:"marketing@club.example",challenge:"unique",revision:"old"};
beforeEach(()=>vi.resetAllMocks());
it("blocks a stale tab or another club before lookup",async()=>{
  await expect(changeModuleSender("a","u",{moduleKey:"sponsoring",expectedTenant:"b"})).rejects.toThrow("scope");
  expect(m.read).not.toHaveBeenCalled();
});
it("does not activate an outdated revision",async()=>{
  m.read.mockResolvedValue(row);
  await expect(changeModuleSender("a","u",{moduleKey:"sponsoring",expectedTenant:"a",revision:"older",operation:"activate"})).rejects.toThrow("stale");
  expect(m.write).not.toHaveBeenCalled();
});
it("requires this tenant's proof even for provider-verified domains",async()=>{
  m.dns.mockResolvedValue([["sce-verification=another"]]);
  expect(await checkModuleSender(row)).toBe("DNS");
  expect(m.provider).not.toHaveBeenCalled();
});
it("checks the exact domain and provider independently",async()=>{
  m.dns.mockResolvedValue([[senderDns(row).value]]);
  m.provider.mockResolvedValueOnce("UNKNOWN").mockResolvedValueOnce("VERIFIED");
  expect(await checkModuleSender(row)).toBe("PROVIDER");
  expect(m.dns).toHaveBeenCalledWith("_sce-sender.club.example.");
  expect(await checkModuleSender(row)).toBe("READY");
});
it("never leaks the FCA crest or arbitrary image URLs to another club",()=>{
  const html=sponsorEmailHtml("Test",{name:"Club <B>",key:"other",logoUrl:"https://invalid.example/x"});
  expect(html).toContain("Club &lt;B&gt;");
  expect(html).not.toMatch(/fcallschwil|invalid\.example|club-v2@sportclubevo/);
  expect([...html.matchAll(/<img[^>]+src="([^"]+)"/g)].map(m => m[1])).toEqual([
    "cid:sce-v2@sportclubevo.com", "cid:tulip-v2@sportclubevo.com",
  ]);
});
