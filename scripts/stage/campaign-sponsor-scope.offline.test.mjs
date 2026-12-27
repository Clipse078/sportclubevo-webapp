// Synthetic exact-tenant roles, actual Prisma campaign persistence, metadata
// preview, classification and archive. No delivery adapter or external contact.
import { beforeAll, afterAll, expect, test, vi } from "vitest";
import { accessDatabase } from "./access-memory.mjs";
import { PERMISSIONS as P } from "../../lib/permissions/permissions";
import { createCampaignDraft, getCampaignById, listCampaigns, updateCampaignDraft, archiveCampaign, publishCampaign } from "../../lib/communication/campaign/campaign-service";
import { previewCampaignContent } from "../../lib/communication/campaign/campaign-preview-service";
import { defaultCampaignOrchestrationMeta } from "../../lib/communication/campaign/campaign-orchestration-meta";
import { hasCampaignSponsorScope } from "../../lib/communication/campaign/campaign-sponsor-scope";
let fixture,db;
const transport=vi.hoisted(()=>({resolve:vi.fn(()=>{throw Error("Delivery must not be called in campaign rehearsal");})}));
vi.mock("server-only",()=>({}));
vi.mock("@/lib/db/prisma",()=>({get prisma(){return db;}}));
vi.mock("@/auth",()=>({auth:async()=>null}));
vi.mock("@/lib/teams/team-document-auth",()=>({resolvePersonIdForUser:async()=>null}));
vi.mock("@/lib/communication/platform/recipient-resolution/resolve-recipients",()=>({resolveCommunicationRecipientsForDispatch:transport.resolve,resolveCommunicationRecipients:transport.resolve}));
const tenantId="fiction", senderUserId="planner",ordinary="editor",foreign="foreign";
const keys=[P.SPONSORING_VIEW,P.SPONSORING_MANAGE,P.COMMUNICATION_CLUB_SEND];
const purpose={...defaultCampaignOrchestrationMeta(),purpose:"PARTNER_ADVERTISING"};
const audienceSpec={composition:"UNION",components:[{structural:{wholeOrganisation:true}}]};
const draft={tenantId,senderUserId,internalName:"Fictional partner campaign",bodyText:"Synthetic planning only",audienceSpec,orchestration:purpose};
const list=viewerUserId=>listCampaigns({tenantId,viewerUserId,viewerCanSend:true});
const get=(campaignId,viewerUserId=senderUserId)=>getCampaignById({tenantId,campaignId,viewerUserId,viewerCanSend:true});
const preview=(campaignId,viewerUserId=senderUserId)=>previewCampaignContent({tenantId,campaignId,viewerUserId,viewerCanSend:true});
beforeAll(async()=>{
  fixture=await accessDatabase();db=fixture.db;
  await db.tenant.createMany({data:[tenantId,foreign].map(id=>({id,key:id,name:id}))});
  await db.user.createMany({data:[senderUserId,ordinary].map(id=>({id,email:`${id}@example.invalid`,passwordHash:"!",firstName:"Synthetic",lastName:"Only"}))});
  await db.tenantMembership.createMany({data:[senderUserId,ordinary].map(userId=>({tenantId,userId}))});
  await db.permission.createMany({data:keys.map(key=>({id:key,key,name:key,module:"USERS",grantableByAdmin:true}))});
  await db.role.createMany({data:[{id:"sponsor",key:"sponsor-scope",name:"Fictional sponsor",scope:"TENANT",tenantId},{id:"communication",key:"communication-scope",name:"Fictional communication",scope:"TENANT",tenantId}]});
  await db.rolePermission.createMany({data:[{roleId:"sponsor",permissionId:P.SPONSORING_VIEW},{roleId:"communication",permissionId:P.COMMUNICATION_CLUB_SEND}]});
  await db.userRole.createMany({data:[{roleId:"sponsor",userId:senderUserId,tenantId},{roleId:"communication",userId:senderUserId,tenantId},{roleId:"communication",userId:ordinary,tenantId}]});
  await db.sponsorOrganisation.createMany({data:[{id:"fixture-sponsor",tenantId,name:"Fictional partner"},{id:"fixture-foreign",tenantId:foreign,name:"Unrelated fictional partner"},{id:"archived",tenantId,name:"Inactive fictional partner",status:"INACTIVE"}]});
});
afterAll(async()=>fixture?.close());

test("real grants, explicit deny, historical scope and draft-only protection",async()=>{
  expect(await hasCampaignSponsorScope(tenantId,senderUserId)).toBe(true);
  expect(await hasCampaignSponsorScope(tenantId,ordinary)).toBe(false);
  expect(await hasCampaignSponsorScope(foreign,senderUserId)).toBe(false);
  await expect(createCampaignDraft({...draft,senderUserId:ordinary})).rejects.toThrow("SPONSOR_CAMPAIGN_ACCESS_DENIED");
  const {id}=await createCampaignDraft(draft);
  const regular=await createCampaignDraft({...draft,internalName:"Fictional club notice",senderUserId:ordinary,orchestration:{...purpose,purpose:"CLUB_INFORMATION"}});
  expect((await list(ordinary)).map(x=>x.id)).toEqual([regular.id]);
  expect((await list(senderUserId)).map(x=>x.id).sort()).toEqual([id,regular.id].sort());
  expect((await get(id)).orchestration.purpose).toBe("PARTNER_ADVERTISING");
  expect((await preview(id)).bodyText).toBe(draft.bodyText);
  await expect(get(id,ordinary)).rejects.toThrow("SPONSOR_CAMPAIGN_ACCESS_DENIED");
  await expect(preview(id,ordinary)).rejects.toThrow("SPONSOR_CAMPAIGN_ACCESS_DENIED");
  await expect(archiveCampaign({tenantId,campaignId:id,actorUserId:ordinary})).rejects.toThrow("SPONSOR_CAMPAIGN_ACCESS_DENIED");
  await expect(updateCampaignDraft({tenantId,campaignId:id,actorUserId:senderUserId,orchestration:{...purpose,purpose:"CLUB_INFORMATION"}})).rejects.toThrow("separaten Entwurf");
  await expect(publishCampaign({tenantId,campaignId:id,senderUserId})).rejects.toThrow("Partnerwerbung");
  expect(transport.resolve).not.toHaveBeenCalled();
  const deny=await db.userPermissionOverride.create({data:{tenantId,userId:senderUserId,permissionId:P.SPONSORING_VIEW,effect:"DENY"}});
  try{
    expect((await list(senderUserId)).map(x=>x.id)).toEqual([regular.id]);
    await expect(get(id)).rejects.toThrow("SPONSOR_CAMPAIGN_ACCESS_DENIED");
    await expect(preview(id)).rejects.toThrow("SPONSOR_CAMPAIGN_ACCESS_DENIED");
  }finally{await db.userPermissionOverride.delete({where:{id:deny.id}});}
  await archiveCampaign({tenantId,campaignId:id,actorUserId:senderUserId});
  expect((await get(id)).status).toBe("ARCHIVED");
  expect((await list(ordinary)).map(x=>x.id)).toEqual([regular.id]);
});

test("direct sponsor selections remain exact tenant and active, never publishable",async()=>{
  for(const id of ["fixture-foreign","archived"]){
    await expect(createCampaignDraft({...draft,audienceSpec:{composition:"UNION",components:[{sponsor:{sponsorOrganisationIds:[id]}}]}})).rejects.toThrow("sponsor organisation not found");
  }
  const {id}=await createCampaignDraft({...draft,orchestration:{...purpose,purpose:"CLUB_INFORMATION"},audienceSpec:{composition:"UNION",components:[{sponsor:{sponsorOrganisationIds:["fixture-sponsor"]}}]}});
  expect((await get(id)).status).toBe("DRAFT");
  await expect(publishCampaign({tenantId,campaignId:id,senderUserId})).rejects.toThrow("Sponsor-Zielgruppen");
  expect(transport.resolve).not.toHaveBeenCalled();
});

test("sponsor option rows fail closed for unrelated membership and malformed nested contact tenant",async()=>{
  const {loadCampaignSponsorOptions,validSponsorPreselection}=await import("../../lib/communication/campaign/campaign-sponsor-options");
  await db.sponsorContact.createMany({data:[
    {id:"picker-valid",tenantId,sponsorOrganisationId:"fixture-sponsor",firstName:"Fictional",lastName:"Valid",email:"private@example.invalid"},
    {id:"picker-inactive",tenantId,sponsorOrganisationId:"fixture-sponsor",firstName:"Fictional",lastName:"Inactive",isActive:false},
    {id:"picker-foreign",tenantId:foreign,sponsorOrganisationId:"fixture-sponsor",firstName:"Fictional",lastName:"Foreign"},
  ]});
  const result=await loadCampaignSponsorOptions({tenantId,tenantKey:tenantId,userId:senderUserId});
  expect(result.canPlanSponsorCampaign).toBe(true);
  expect(result.organisations.map(row=>row.id)).toEqual(["fixture-sponsor"]);
  expect(result.organisations[0].contacts).toEqual([{id:"picker-valid",displayName:"Fictional Valid",isPrimary:false}]);
  expect(validSponsorPreselection(result,["fixture-sponsor"],["picker-foreign"])).toBe(false);
  expect(validSponsorPreselection(result,["fixture-sponsor"],["picker-valid"])).toBe(true);
  expect(await loadCampaignSponsorOptions({tenantId,tenantKey:tenantId,userId:ordinary})).toEqual({canPlanSponsorCampaign:false,organisations:[]});
});
