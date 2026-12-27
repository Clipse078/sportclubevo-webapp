import { beforeEach, expect, test, vi } from "vitest";
const fixture=vi.hoisted(()=>({scope:vi.fn(), persons:vi.fn(), contacts:vi.fn()}));
vi.mock("@/lib/communication/audience/contact-access",()=>({readLiveCommunicationContactDetails:fixture.contacts}));
vi.mock("@/lib/db/prisma",()=>({prisma:{person:{findMany:fixture.persons}}}));
vi.mock("@/lib/communication/platform/recipient-resolution/sender-communication-scope",()=>({
  resolveSenderCommunicationScope:fixture.scope,
}));
import { searchDirectMessageRecipients, listDirectMessageRecipientsInScope } from "../direct-recipient-search";

beforeEach(()=>{
  vi.resetAllMocks();
  fixture.contacts.mockResolvedValue(false);
  fixture.scope.mockResolvedValue({scope:{allowedSubjectPersonIds:new Set(["person-fixture"])}});
  fixture.persons.mockResolvedValue([{id:"person-fixture",userId:null,firstName:"Fiktiv",lastName:"Test",
    displayName:null,email:null,trainerTeamMembers:[],orgUnitMemberships:[]}]);
});
const input={tenantId:"fixture-club",senderUserId:"fixture-user",limit:5};
test.each([(args:typeof input)=>searchDirectMessageRecipients({...args,query:"Fi"}),listDirectMessageRecipientsInScope])(
  "recipient rows and relationship labels are limited to current tenant and season",async load=>{
    const result=await load(input);
    expect(result).toHaveLength(1);
    const query=fixture.persons.mock.calls[0]![0];
    expect(query.take).toBe(6);
    expect(query.where).toMatchObject({tenantId:"fixture-club",isActive:true,id:{in:["person-fixture"]}});
    expect(query.select.trainerTeamMembers.where).toMatchObject({status:"ACTIVE",teamSeason:{
      status:"ACTIVE",team:{tenantId:"fixture-club",isActive:true},season:{isActive:true},
    }});
    expect(query.select.orgUnitMemberships.where).toMatchObject({tenantId:"fixture-club",status:"ACTIVE",orgUnit:{tenantId:"fixture-club",status:"ACTIVE",archivedAt:null}});
  });
test("revoked direct sender cannot load recipient names or labels",async()=>{
  fixture.scope.mockResolvedValue({scope:{allowedSubjectPersonIds:new Set()}});
  expect(await searchDirectMessageRecipients({...input,query:"Fi"})).toEqual([]);
  expect(await listDirectMessageRecipientsInScope(input)).toEqual([]);
  expect(fixture.persons).not.toHaveBeenCalled();
});


test("a sender without contact permission cannot search by or receive an email address",async()=>{
  fixture.persons.mockResolvedValue([{id:"person-fixture",userId:null,firstName:"Fiktiv",lastName:"Test",
    displayName:null,email:"synthetic@example.invalid",trainerTeamMembers:[],orgUnitMemberships:[]}]);
  const result=await searchDirectMessageRecipients({...input,query:"synthetic@example.invalid"});
  expect(fixture.persons.mock.calls[0]![0].where.OR).not.toContainEqual(expect.objectContaining({email:expect.anything()}));
  expect(result[0]?.email).toBeNull();
  fixture.contacts.mockResolvedValue(true);
  const allowed=await searchDirectMessageRecipients({...input,query:"synthetic@example.invalid"});
  expect(fixture.persons.mock.lastCall![0].where.OR).toContainEqual(expect.objectContaining({email:expect.anything()}));
  expect(allowed[0]?.email).toBe("synthetic@example.invalid");
});

test("revoked scope or contact grant discards previously read results",async()=>{
  fixture.contacts.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
  expect(await searchDirectMessageRecipients({...input,query:"Fi"})).toEqual([]);
  fixture.contacts.mockResolvedValue(false);
  fixture.scope.mockResolvedValueOnce({scope:{allowedSubjectPersonIds:new Set(["person-fixture"])}})
    .mockResolvedValueOnce({scope:{allowedSubjectPersonIds:new Set()}});
  expect(await listDirectMessageRecipientsInScope(input)).toEqual([]);
});
