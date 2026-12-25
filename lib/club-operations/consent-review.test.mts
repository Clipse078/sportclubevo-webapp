import {vi,beforeEach,test,expect} from "vitest";
import {PERMISSIONS} from "@/lib/permissions/permissions";
const m=vi.hoisted(()=>({
  operator:vi.fn(),permissions:vi.fn(),person:vi.fn(),decisions:vi.fn(),relationships:vi.fn(),declarations:vi.fn()
}));
vi.mock("server-only",()=>({}));
vi.mock("./access",()=>({operator:m.operator}));
vi.mock("@/lib/permissions/request-effective-permissions",()=>({getRequestEffectivePermissions:m.permissions}));
vi.mock("@/lib/db/prisma",()=>({prisma:{
  person:{findFirst:m.person},personConsentDecision:{findMany:m.decisions},
  guardianRelationship:{findMany:m.relationships},personConsentAuthorityDeclaration:{findMany:m.declarations}
}}));
import {reviewConsent} from "./consent-review";
const grants=[PERMISSIONS.PEOPLE_VIEW,PERMISSIONS.PEOPLE_AUDIT_VIEW,
  PERMISSIONS.CONSENT_AUDIT_VIEW,PERMISSIONS.CONSENT_MEDIA_VIEW];
const row={
  category:"NAME_PUBLICATION",decision:"WITHDRAWN",sequence:2,createdAt:new Date("2025-01-02"),
  templateVersionId:"v1",wordingHash:"hash",
  authority:{tenantId:"t",subjectPersonId:"s",actorPersonId:"g",actor:{tenantId:"t",isActive:true},
    verifiedAt:new Date("2025-01-01"),validUntil:null,templateVersionId:"v1",wordingHash:"hash"}
};
const review=()=>reviewConsent("t","u","person:s","NAME_PUBLICATION");
beforeEach(()=>{
  vi.resetAllMocks();
  m.operator.mockResolvedValue({t:"t",user:"u"});
  m.permissions.mockResolvedValue({tenant:grants});
  m.person.mockResolvedValue({id:"s",firstName:"Test",lastName:"Fixture"});
  m.decisions.mockResolvedValue([row]);
  m.relationships.mockResolvedValue([{guardianPersonId:"g"}]);
  m.declarations.mockResolvedValue([]);
});
test("foreign scope, switched account, unrecognised purpose and partial permissions cannot query records",async()=>{
  expect(await reviewConsent("elsewhere","u","person:s")).toBeNull();
  expect(await reviewConsent("t","another","person:s")).toBeNull();
  expect(await reviewConsent("t","u","person:s","private")).toBeNull();
  for(const g of grants){
    m.permissions.mockResolvedValueOnce({tenant:grants.filter(k=>k!==g),platform:grants});
    expect(await review()).toBeNull();
  }
  m.person.mockResolvedValueOnce(null);
  expect(await review()).toBeNull();
  m.person.mockResolvedValueOnce({id:"admin"}).mockResolvedValueOnce(null);
  expect(await review()).toBeNull();
  expect(m.decisions).not.toHaveBeenCalled();
  expect(m.relationships).not.toHaveBeenCalled();
  expect(m.declarations).not.toHaveBeenCalled();
});
test("purpose filter applies before limiting, attribution is minimal and withdrawal retained",async()=>{
  const result=await review();
  expect(m.decisions.mock.calls[0][0]).toMatchObject({
    where:{tenantId:"t",personId:"s",category:"NAME_PUBLICATION"},orderBy:[{sequence:"desc"}],take:51
  });
  expect(result?.entries[0]).toMatchObject({source:"Vertretung mit Nachweis",decision:"Widerrufen"});
  expect(JSON.stringify(result)).not.toContain("hash");
  expect(m.relationships.mock.calls[0][0].where).toMatchObject({
    tenantId:"t",childPersonId:"s",guardianPersonId:{in:["g"]},guardianPerson:{tenantId:"t",isActive:true}
  });
  m.relationships.mockResolvedValueOnce([]);
  expect((await review())?.entries[0].source).toBe("Vertretung prüfen");
});
test("outstanding, denied and over-limit reviews require verification even for linked guardians",async()=>{
  const open={invitation:{subjectPersonId:"s"},reviews:[]};
  for(const rows of [[open],[{...open,reviews:[{decision:"REJECTED"}]}],Array(101).fill({...open,reviews:[{decision:"APPROVED"}]})]){
    m.declarations.mockResolvedValueOnce(rows);
    const result=await review();
    expect(result?.hold).toBe(true);
    expect(result?.entries[0]).toMatchObject({source:"Nachweis prüfen",decision:"Widerrufen"});
  }
  expect(m.declarations.mock.calls[0][0].where).toMatchObject({tenantId:"t",invitation:{tenantId:"t",subjectPersonId:{in:["s"]}}});
  m.declarations.mockResolvedValueOnce([{...open,reviews:[{decision:"APPROVED"}]}]);
  expect((await review())?.hold).toBe(false);
});
