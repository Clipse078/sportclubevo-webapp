import {vi,beforeEach,test,expect} from "vitest";
import {PERMISSIONS} from "@/lib/permissions/permissions";
const m=vi.hoisted(()=>({
  overview:vi.fn(),operator:vi.fn(),permissions:vi.fn(),find:vi.fn(),person:vi.fn(),decisions:vi.fn(),relationships:vi.fn(),declarations:vi.fn()
}));
vi.mock("server-only",()=>({}));
vi.mock("./access",()=>({operator:m.operator}));
vi.mock("@/lib/permissions/request-effective-permissions",()=>({getRequestEffectivePermissions:m.permissions}));
vi.mock("@/lib/db/prisma",()=>({prisma:{
  $queryRaw:m.overview,person:{findMany:m.find,findFirst:m.person},personConsentDecision:{findMany:m.decisions},
  guardianRelationship:{findMany:m.relationships},personConsentAuthorityDeclaration:{findMany:m.declarations}
}}));
import {findConsentSubjects,reviewConsent} from "./consent-review";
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
  m.person.mockResolvedValue({id:"s",firstName:"Test",lastName:"Fixture",tenant:{timezone:"Europe/Zurich"}});
  m.decisions.mockResolvedValue([row]);
  m.relationships.mockResolvedValue([{guardianPersonId:"g",createdAt:new Date("2024-01-01"),relationshipType:"LEGAL_GUARDIAN"}]);
  m.declarations.mockResolvedValue([]);
  m.overview.mockResolvedValue([]);
});
test("audit history displays the club time of a withdrawal",async()=>{
  expect((await review())?.entries[0]?.time).toContain("01:00:00");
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
  expect(m.overview).not.toHaveBeenCalled();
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

test("a later relationship or unspecified contact alone never substantiates historical guardian evidence",async()=>{
  for(const [relationshipType,createdAt] of [["MOTHER","2025-04-10"],["OTHER","2024-01-01"]]){
    m.relationships.mockResolvedValueOnce([{guardianPersonId:"g",createdAt:new Date(createdAt),relationshipType}]);
    expect((await review())?.entries[0].source).toBe("Vertretung prüfen");
  }
});
test("history window stays scoped and refreshes the latest withdrawal above older decisions",async()=>{
  const many=Array.from({length:51},(_,i)=>({...row,sequence:90-i}));
  m.decisions.mockResolvedValueOnce(many);
  const first=await review();
  expect(first?.entries.length).toBe(50);
  expect(first?.nextBefore).toBe(41);
  m.decisions.mockResolvedValueOnce([{...row,sequence:40,decision:"GRANTED"}])
    .mockResolvedValueOnce([{decision:"WITHDRAWN",sequence:91}]);
  const past=await reviewConsent("t","u","person:s","NAME_PUBLICATION",41);
  expect(past?.nextBefore).toBeUndefined();
  expect(past?.entries[0].decision).toBe("Erteilt");
  expect(past?.latest).toEqual({decision:"Widerrufen",sequence:91});
  const where={tenantId:"t",personId:"s",category:"NAME_PUBLICATION"};
  expect(m.decisions.mock.calls[1][0].where).toEqual({...where,sequence:{lt:41}});
  expect(m.decisions.mock.calls[2][0]).toMatchObject({where,orderBy:{sequence:"desc"},take:1});
  m.permissions.mockResolvedValue({tenant:[]});
  expect(await reviewConsent("t","u","person:s","NAME_PUBLICATION",41)).toBeNull();
  expect(m.decisions).toHaveBeenCalledTimes(3);
});
test("ambiguous or invalid sequence boundaries never reach decision records",async()=>{
  for(const value of [-1,0.1,NaN,2147483648])expect(await reviewConsent("t","u","person:s","NAME_PUBLICATION",value)).toBeNull();
  expect(await reviewConsent("t","u","person:s","",9)).toBeNull();
  expect(m.decisions).not.toHaveBeenCalled();
});

test("consent lookup requires every grant and never widens a malformed search",async()=>{
  const find=(term="Test")=>findConsentSubjects("t","u",term);
  for(const key of grants){
    m.permissions.mockResolvedValueOnce({tenant:grants.filter(g=>g!==key)});
    expect(await find()).toEqual([]);
  }
  for(const term of ["%", "T_", "T\\", "Test\0", "x", "test ".repeat(9)])expect(await find(term)).toEqual([]);
  expect(await findConsentSubjects("foreign","u","Test")).toEqual([]);
  expect(m.find).not.toHaveBeenCalled();
  m.find.mockResolvedValue([{id:"s",firstName:"Test",lastName:"Fixture",email:"private"}]);
  expect(await find()).toEqual([{id:"person:s",name:"Test Fixture"}]);
  expect(m.find.mock.calls[0][0]).toMatchObject({
    select:{id:true,firstName:true,lastName:true},take:15,where:{tenantId:"t",isActive:true}
  });
  expect(m.decisions).not.toHaveBeenCalled();
});
test("revocation while searching or reading consent evidence suppresses the response",async()=>{
  m.find.mockResolvedValue([{id:"s",firstName:"Test",lastName:"Fixture"}]);
  m.permissions.mockResolvedValueOnce({tenant:grants}).mockResolvedValueOnce({tenant:[]});
  expect(await findConsentSubjects("t","u","Test")).toEqual([]);
  m.operator.mockResolvedValueOnce({t:"t",user:"u"}).mockResolvedValueOnce({t:"other",user:"u"});
  expect(await review()).toBeNull();
  expect(m.decisions).toHaveBeenCalledOnce();
});

test("all purposes expose the most recent withdrawal outside the history window without actor evidence",async()=>{
  m.decisions.mockResolvedValue(Array.from({length:51},(_,i)=>({...row,sequence:80-i,decision:"GRANTED"})));
  m.overview.mockResolvedValue([{category:"VIDEO_PUBLICATION",sequence:7,decision:"WITHDRAWN",secret:"hidden"},
    {category:"unknown",decision:"DENIED",sequence:2}]);
  const result=await reviewConsent("t","u","person:s");
  expect(result?.byPurpose).toEqual([{purpose:"VIDEO_PUBLICATION",sequence:7,decision:"Widerrufen"}]);
  expect(result?.entries).toHaveLength(50);
  const [sql,keys,t,person]=m.overview.mock.calls[0];
  expect(sql.join(" ")).toContain("ORDER BY sequence DESC LIMIT 1");
  expect(JSON.parse(keys)).toContain("VIDEO_PUBLICATION");
  expect([t,person]).toEqual(["t","s"]);
  await review();
  expect(m.overview).toHaveBeenCalledOnce();
});
test("deactivated subject and lost role cannot return the purpose summary",async()=>{
  m.overview.mockResolvedValue([{category:"VIDEO_PUBLICATION",decision:"DENIED",sequence:2}]);
  m.person.mockResolvedValueOnce({id:"u"}).mockResolvedValueOnce({id:"s"})
    .mockResolvedValueOnce({id:"u"}).mockResolvedValueOnce(null);
  expect(await reviewConsent("t","u","person:s")).toBeNull();
  m.permissions.mockResolvedValueOnce({tenant:grants}).mockResolvedValueOnce({tenant:[]});
  expect(await reviewConsent("t","u","person:s")).toBeNull();
});
