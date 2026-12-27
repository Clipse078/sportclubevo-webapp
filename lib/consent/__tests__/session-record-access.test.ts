import { beforeEach,describe,expect,it,vi } from "vitest";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
const m=vi.hoisted(()=>({fresh:vi.fn(),person:vi.fn(),active:vi.fn(),session:vi.fn()}));
vi.mock("@/lib/permissions/services/effective-permission-resolver",()=>({readFreshRecordSources:m.fresh}));
vi.mock("@/lib/db/prisma",()=>({prisma:{person:{findMany:m.person}}}));
vi.mock("@/lib/tenants/active-tenant",()=>({getActiveTenantId:m.active}));
vi.mock("@/lib/auth/get-request-auth-session",()=>({getRequestAuthSession:m.session}));
import {createSessionConsentWriteDependencies} from "../session-write-dependencies";
import {requireCurrentConsentAccess} from "../write-service";

const actor={tenantId:"club",actorPersonId:"person"};
const user={id:"user"};
const keys=[P.CONSENT_LINK_ISSUE,P.PEOPLE_CONTACT_VIEW];
const tx={person:{findMany:vi.fn()}};
beforeEach(()=>{
 vi.resetAllMocks();
 m.active.mockResolvedValue("club");
 m.session.mockResolvedValue({user});
 const people=[{id:"person",tenant:{key:"club-key"}}];
 m.person.mockResolvedValue(people);tx.person.findMany.mockResolvedValue(people);
 m.fresh.mockResolvedValue({tenant:keys,platform:[],denied:new Set()});
});
describe("signed-in current consent authority",()=>{
 it("uses the actual transaction, never a cached permission snapshot or a different actor",async()=>{
  const deps=createSessionConsentWriteDependencies("club",[P.PEOPLE_CONTACT_VIEW]);
  expect(await deps.authorize("ISSUE_LINK")).toEqual(actor);
  await requireCurrentConsentAccess(deps,"ISSUE_LINK",tx as never,actor);
  expect(tx.person.findMany).toHaveBeenCalledWith({
   where:{tenantId:"club",userId:"user",isActive:true,user:{isActive:true},tenant:{status:"ACTIVE"}},
   take:2,select:{id:true,tenant:{select:{key:true}}},
  });
  expect(m.fresh).toHaveBeenLastCalledWith(tx,{tenantId:"club",tenantKey:"club-key",userId:"user"});
  m.fresh.mockResolvedValue({tenant:keys,platform:keys,denied:new Set([P.CONSENT_LINK_ISSUE])});
  await expect(requireCurrentConsentAccess(deps,"ISSUE_LINK",tx as never,actor)).rejects.toThrow("Consent access changed");
 });
 it.each([{id:"user",isImpersonating:true},{id:"user",effectiveUserId:"other"},null])("does not query people under an invalid session (%j)",async invalid=>{
  m.session.mockResolvedValue({user:invalid});
  expect(await createSessionConsentWriteDependencies("club").authorize("ISSUE_LINK")).toBeNull();
  expect(m.person).not.toHaveBeenCalled();
 });
 it("rejects mismatch, duplicate active links and each omitted explicit permission",async()=>{
  const deps=createSessionConsentWriteDependencies("club",[P.PEOPLE_CONTACT_VIEW]);
  m.active.mockResolvedValueOnce("foreign");
  expect(await deps.authorize("ISSUE_LINK")).toBeNull();
  expect(m.person).not.toHaveBeenCalled();
  m.person.mockResolvedValueOnce([{id:"a"},{id:"b"}]);
  expect(await deps.authorize("ISSUE_LINK")).toBeNull();
  expect(m.fresh).not.toHaveBeenCalled();
  m.fresh.mockResolvedValueOnce({tenant:[P.CONSENT_LINK_ISSUE],platform:[],denied:new Set()});
  expect(await deps.authorize("ISSUE_LINK")).toBeNull();
  expect(await deps.authorize("VERIFY_AUTHORITY")).toBeNull();
 });
 it("never attributes a changed person or membership to an earlier actor",async()=>{
  const deps=createSessionConsentWriteDependencies("club");
  tx.person.findMany.mockResolvedValue([{id:"replacement",tenant:{key:"club-key"}}]);
  await expect(requireCurrentConsentAccess(deps,"ISSUE_LINK",tx as never,actor)).rejects.toThrow("Consent access changed");
  m.fresh.mockResolvedValue(null);
  expect(await deps.authorize("ISSUE_LINK")).toBeNull();
 });
});
