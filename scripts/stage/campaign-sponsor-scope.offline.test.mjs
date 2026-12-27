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
const keys=[P.SPONSORING_VIEW,P.SPONSORING_MANAGE,P.COMMUNICATION_CLUB_SEND,P.COMMUNICATION_TEMPLATES_MANAGE,P.COMMUNICATION_ZIELGRUPPEN_MANAGE];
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
  await db.rolePermission.createMany({data:[{roleId:"sponsor",permissionId:P.SPONSORING_VIEW},{roleId:"communication",permissionId:P.COMMUNICATION_CLUB_SEND},{roleId:"communication",permissionId:P.COMMUNICATION_TEMPLATES_MANAGE}]});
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

test("template access and provenance never declassify partner advertisements or reveal sponsor drafts",async()=>{
  const {listPlatformCommunicationTemplates,getPlatformCommunicationTemplate,createPlatformCommunicationTemplate,updatePlatformCommunicationTemplate,archivePlatformCommunicationTemplate,duplicatePlatformCommunicationTemplate,createDraftFromPlatformTemplate,createTemplateFromCommunication}=await import("../../lib/communication/templates/platform-template-service");
  const {listVorlagenForManagement}=await import("../../lib/communication/templates/template-management-service");
  const {getTemplateUsageSummary}=await import("../../lib/communication/templates/template-usage-references");
  const template={tenantId,actorUserId:senderUserId,name:"Fictional advertisement",kind:"CAMPAIGN",bodyText:"Synthetic only",audienceSpec,orchestration:purpose};
  await expect(createPlatformCommunicationTemplate({...template,actorUserId:ordinary})).rejects.toThrow("SPONSOR_CAMPAIGN_ACCESS_DENIED");
  const {id}=await createPlatformCommunicationTemplate(template);
  const general=await createPlatformCommunicationTemplate({...template,name:"Ordinary",actorUserId:ordinary,orchestration:{...purpose,purpose:"CLUB_INFORMATION"}});
  const read=viewerUserId=>({tenantId,viewerUserId});
  expect((await listPlatformCommunicationTemplates(read(ordinary))).map(t=>t.id)).toEqual([general.id]);
  expect((await listVorlagenForManagement({...read(ordinary),tenantKey:tenantId})).map(t=>t.id)).toEqual([general.id]);
  expect((await listPlatformCommunicationTemplates(read(senderUserId))).map(t=>t.id).sort()).toEqual([id,general.id].sort());
  await expect(getPlatformCommunicationTemplate({...read(ordinary),templateId:id})).rejects.toThrow("SPONSOR_CAMPAIGN_ACCESS_DENIED");
  const asOrdinary={tenantId,templateId:id,actorUserId:ordinary};
  await expect(duplicatePlatformCommunicationTemplate(asOrdinary)).rejects.toThrow("SPONSOR_CAMPAIGN_ACCESS_DENIED");
  await expect(createDraftFromPlatformTemplate(asOrdinary)).rejects.toThrow("SPONSOR_CAMPAIGN_ACCESS_DENIED");
  await expect(archivePlatformCommunicationTemplate(asOrdinary)).rejects.toThrow("SPONSOR_CAMPAIGN_ACCESS_DENIED");
  await expect(updatePlatformCommunicationTemplate({...asOrdinary,name:"Changed"})).rejects.toThrow("SPONSOR_CAMPAIGN_ACCESS_DENIED");
  await expect(updatePlatformCommunicationTemplate({...asOrdinary,actorUserId:senderUserId,orchestration:{...purpose,purpose:"CLUB_INFORMATION"}})).rejects.toThrow("separate Vorlage");
  const created=await createDraftFromPlatformTemplate({...asOrdinary,actorUserId:senderUserId});
  expect((await get(created.id)).orchestration.purpose).toBe("PARTNER_ADVERTISING");
  await expect(createTemplateFromCommunication({tenantId,actorUserId:senderUserId,communicationId:created.id,name:"Generic copy"})).rejects.toThrow("allgemeine Textvorlagen");
  // A general template can later be used to create restricted content. Its
  // provenance must not expose that restricted communication through counts.
  await db.platformCommunication.update({where:{id:created.id},data:{sourcePlatformTemplateId:general.id}});
  const usage=viewerUserId=>getTemplateUsageSummary({tenantId,tenantKey:tenantId,userId:viewerUserId},general.id);
  expect((await usage(senderUserId)).references.map(row=>row.id)).toEqual([created.id]);
  expect(await usage(ordinary)).toEqual({totalCount:0,truncated:false,references:[]});
  expect(await usage("no-membership")).toEqual({totalCount:0,truncated:false,references:[]});
  const legacy=await db.platformCommunicationTemplate.create({data:{tenantId,name:"Malformed fictional legacy",kind:"CAMPAIGN",status:"DRAFT",bodyText:"Fiktiv",audienceSpecJson:audienceSpec,orchestrationMetaJson:{purpose:"PARTNER_ADVERTISING"}}});
  expect((await getPlatformCommunicationTemplate({...read(senderUserId),templateId:legacy.id})).orchestration.purpose).toBe("PARTNER_ADVERTISING");
  await expect(getPlatformCommunicationTemplate({...read(ordinary),templateId:legacy.id})).rejects.toThrow("SPONSOR_CAMPAIGN_ACCESS_DENIED");
  const duplicate=await duplicatePlatformCommunicationTemplate({...asOrdinary,actorUserId:senderUserId});
  expect((await getPlatformCommunicationTemplate({...read(senderUserId),templateId:duplicate.id})).orchestration.purpose).toBe("PARTNER_ADVERTISING");
  await archivePlatformCommunicationTemplate({...asOrdinary,actorUserId:senderUserId});
  expect((await getPlatformCommunicationTemplate({...read(senderUserId),templateId:id})).status).toBe("ARCHIVED");
  expect(transport.resolve).not.toHaveBeenCalled();
});

test("saved audience changes cannot disclose, declassify, ready or publish legacy nested sponsor intent",async()=>{
  const {markCampaignReady}=await import("../../lib/communication/campaign/campaign-service");
  const {createPlatformCommunicationTemplate,listPlatformCommunicationTemplates,getPlatformCommunicationTemplate,createDraftFromPlatformTemplate,updatePlatformCommunicationTemplate}=await import("../../lib/communication/templates/platform-template-service");
  const document=audience=>({schemaVersion:2,audience,resolverClause:null});
  const groupSpec=id=>({composition:"UNION",components:[{savedTargetGroupIds:[id]}]});
  await db.targetGroup.createMany({data:[
    {tenantId,id:"fixture-leaf",key:"fixture-leaf",name:"Synthetic leaf",ruleJson:document(audienceSpec)},
    {tenantId,id:"fixture-parent",key:"fixture-parent",name:"Synthetic parent",ruleJson:document(groupSpec("fixture-leaf"))},
  ]});
  const scopedAudience=groupSpec("fixture-parent");
  const ordinaryPurpose={...purpose,purpose:"CLUB_INFORMATION"};
  const campaign=await createCampaignDraft({...draft,senderUserId,internalName:"Synthetic nested",audienceSpec:scopedAudience,orchestration:ordinaryPurpose});
  const template=await createPlatformCommunicationTemplate({tenantId,actorUserId:ordinary,name:"Synthetic nested template",kind:"CAMPAIGN",bodyText:"Synthetic only",audienceSpec:scopedAudience,orchestration:ordinaryPurpose});
  expect((await list(ordinary)).some(r=>r.id===campaign.id)).toBe(true);
  expect((await listPlatformCommunicationTemplates({tenantId,viewerUserId:ordinary})).some(r=>r.id===template.id)).toBe(true);
  // Simulate a historical unsupported saved audience edit with direct fixtures.
  await db.targetGroup.update({where:{id:"fixture-leaf"},data:{ruleJson:document({composition:"UNION",components:[{sponsor:{allActiveSponsors:true}}]})}});
  expect((await list(ordinary)).some(r=>r.id===campaign.id)).toBe(false);
  expect((await listPlatformCommunicationTemplates({tenantId,viewerUserId:ordinary})).some(r=>r.id===template.id)).toBe(false);
  await expect(get(campaign.id,ordinary)).rejects.toThrow("SPONSOR_CAMPAIGN_ACCESS_DENIED");
  await expect(getPlatformCommunicationTemplate({tenantId,templateId:template.id,viewerUserId:ordinary})).rejects.toThrow("SPONSOR_CAMPAIGN_ACCESS_DENIED");
  expect(await getPlatformCommunicationTemplate({tenantId,templateId:template.id,viewerUserId:senderUserId})).toMatchObject({sponsorRestricted:true,audienceReviewRequired:true,savedAudienceUnavailable:true});
  expect(await get(campaign.id)).toMatchObject({audienceReviewRequired:true});
  expect((await listPlatformCommunicationTemplates({tenantId,viewerUserId:senderUserId})).find(row=>row.id===template.id)).toMatchObject({savedAudienceUnavailable:true});
  await expect(updateCampaignDraft({tenantId,campaignId:campaign.id,actorUserId:senderUserId,audienceSpec})).rejects.toThrow("Zielgruppe prüfen");
  await expect(updatePlatformCommunicationTemplate({tenantId,templateId:template.id,actorUserId:senderUserId,audienceSpec})).rejects.toThrow("Zielgruppe prüfen");
  await expect(createDraftFromPlatformTemplate({tenantId,templateId:template.id,actorUserId:senderUserId})).rejects.toThrow("Zielgruppe prüfen");
  await expect(markCampaignReady({tenantId,campaignId:campaign.id,actorUserId:ordinary})).rejects.toThrow("Zielgruppe prüfen");
  await expect(publishCampaign({tenantId,campaignId:campaign.id,senderUserId})).rejects.toThrow("Zielgruppe prüfen");
  expect(transport.resolve).not.toHaveBeenCalled();
  expect((await db.platformCommunication.findUnique({where:{id:campaign.id}})).status).toBe("DRAFT");
});

test("saved-group picker and usage are tenant- and domain-scoped, without per-group provenance queries",async()=>{
  const {listZielgruppenForManagement,getZielgruppeForManagement,updateZielgruppe}=await import("../../lib/communication/zielgruppen/management-service");
  const {getZielgruppeUsageSummary}=await import("../../lib/communication/zielgruppen/usage-references");
  const {createPlatformCommunicationTemplate}=await import("../../lib/communication/templates/platform-template-service");
  const {resolveTargetGroup}=await import("../../lib/org/target-group-resolver");
  await db.targetGroup.createMany({data:[
    {tenantId,id:"usage-group",key:"usage-group",name:"Synthetic visible group"},
    {tenantId:foreign,id:"foreign-group",key:"foreign-group",name:"Synthetic foreign group"},
  ]});
  const groupAudience={composition:"UNION",components:[{savedTargetGroupIds:["usage-group"]}]};
  const regular=await createCampaignDraft({...draft,senderUserId:ordinary,internalName:"Synthetic visible usage",audienceSpec:groupAudience,orchestration:{...purpose,purpose:"CLUB_INFORMATION"}});
  const commercial=await createCampaignDraft({...draft,internalName:"Synthetic restricted usage",audienceSpec:groupAudience});
  const template=await createPlatformCommunicationTemplate({tenantId,actorUserId:ordinary,name:"Synthetic normal template usage",kind:"CAMPAIGN",audienceSpec:groupAudience,bodyText:"Synthetic only"});
  const privateConversation=await db.platformCommunicationConversation.create({data:{tenantId,contextKind:"ORGANISATION",conversationKind:"DIRECT_THREAD",namedThreadSlug:"synthetic-usage-private"}});
  await db.platformCommunication.create({data:{id:"private-usage",tenantId,conversationId:privateConversation.id,kind:"MESSAGE",status:"DRAFT",contextRef:{kind:"ORGANISATION",tenantId},bodyText:"Synthetic",subject:"Synthetic private thread",audienceSpecJson:groupAudience}});
  const as=userId=>({tenantId,tenantKey:tenantId,userId});
  const ordinaryUsage=await getZielgruppeUsageSummary(as(ordinary),"usage-group");
  expect(ordinaryUsage.references.map(r=>r.id).sort()).toEqual([regular.id,template.id].sort());
  expect((await getZielgruppeUsageSummary(as(senderUserId),"usage-group")).references.map(r=>r.id).sort()).toEqual([regular.id,template.id,commercial.id].sort());
  const picker=await listZielgruppenForManagement({tenantId});
  expect(picker.some(r=>r.id==="fixture-leaf"||r.id==="fixture-parent"||r.id==="foreign-group")).toBe(false);
  expect(picker.find(r=>r.id==="usage-group").usageReferenceCount).toBe(0);
  const management=await listZielgruppenForManagement({tenantId,usageViewer:{tenantKey:tenantId,userId:ordinary}});
  expect(management.find(r=>r.id==="usage-group").usageReferenceCount).toBe(2);
  expect(await getZielgruppeForManagement(tenantId,"fixture-parent")).toBeNull();
  expect(await getZielgruppeForManagement(tenantId,"foreign-group")).toBeNull();
  expect(await resolveTargetGroup("fixture-leaf",tenantId)).toBeNull();
  await expect(updateZielgruppe({tenantId,actor:{tenantKey:tenantId,userId:senderUserId},targetGroupId:"fixture-parent",name:"Synthetic unsafe update"})).rejects.toMatchObject({code:"FORBIDDEN"});
  expect((await db.targetGroup.findUnique({where:{id:"fixture-parent"}})).name).toBe("Synthetic parent");
});

test("actual saved-group writes require live exact tenant permission and persist redacted audit atomically",async()=>{
  const {createZielgruppe,updateZielgruppe,archiveZielgruppe,restoreZielgruppe,duplicateZielgruppe}=await import("../../lib/communication/zielgruppen/management-service");
  const {EMPTY_ZIELGRUPPE_EDITOR_DEFINITION}=await import("../../lib/communication/zielgruppen/editor-model");
  const {zielgruppeActorFromSession}=await import("../../lib/communication/zielgruppen/mutation-authority");
  const actor={tenantKey:tenantId,userId:senderUserId};
  const input={tenantId,actor,name:"Fictional audit specimen",description:"Synthetic private text",definition:{...EMPTY_ZIELGRUPPE_EDITOR_DEFINITION,wholeOrganisation:true}};
  expect(zielgruppeActorFromSession({id:senderUserId,isImpersonating:true},tenantId)).toBeNull();
  expect(zielgruppeActorFromSession({id:senderUserId,effectiveUserId:ordinary},tenantId)).toBeNull();
  await expect(createZielgruppe(input)).rejects.toMatchObject({code:"FORBIDDEN"});
  await db.rolePermission.create({data:{roleId:"sponsor",permissionId:P.COMMUNICATION_ZIELGRUPPEN_MANAGE}});
  await expect(createZielgruppe({...input,actor:{...actor,userId:ordinary}})).rejects.toMatchObject({code:"FORBIDDEN"});
  await expect(createZielgruppe({...input,actor:{...actor,tenantKey:foreign}})).rejects.toMatchObject({code:"FORBIDDEN"});
  await expect(updateZielgruppe({tenantId,actor,targetGroupId:"fixture-parent",name:"Synthetic unsafe update"})).rejects.toMatchObject({code:"FORBIDDEN"});
  const created=await createZielgruppe(input);
  await updateZielgruppe({tenantId,actor,targetGroupId:created.id,name:"Fictional updated specimen",expectedUpdatedAt:created.updatedAt.toISOString()});
  await expect(updateZielgruppe({tenantId,actor,targetGroupId:created.id,name:"Stale",expectedUpdatedAt:new Date(0).toISOString()})).rejects.toMatchObject({code:"CONFLICT"});
  await archiveZielgruppe(tenantId,created.id,actor);
  await restoreZielgruppe(tenantId,created.id,actor);
  const duplicate=await duplicateZielgruppe({tenantId,actor,sourceTargetGroupId:created.id});
  expect(duplicate.id).not.toBe(created.id);
  await expect(updateZielgruppe({tenantId,actor,targetGroupId:"foreign-group",name:"Invalid"})).rejects.toMatchObject({code:"NOT_FOUND"});
  const deny=await db.userPermissionOverride.create({data:{tenantId,userId:senderUserId,permissionId:P.COMMUNICATION_ZIELGRUPPEN_MANAGE,effect:"DENY"}});
  await expect(archiveZielgruppe(tenantId,created.id,actor)).rejects.toMatchObject({code:"FORBIDDEN"});
  expect((await db.targetGroup.findUnique({where:{id:created.id}})).status).toBe("ACTIVE");
  const audit=await db.auditLog.findMany({where:{tenantId,actorUserId:senderUserId,entityType:"TargetGroup",entityId:{in:[created.id,duplicate.id]}}});
  expect(audit.map(row=>row.action).sort()).toEqual(["TARGET_GROUP_CREATED","TARGET_GROUP_UPDATED","TARGET_GROUP_ARCHIVED","TARGET_GROUP_RESTORED","TARGET_GROUP_DUPLICATED"].sort());
  expect(JSON.stringify(audit)).not.toMatch(/Fictional audit specimen|Synthetic private text|Fictional updated specimen/);
  expect(deny.id).toBeTruthy();
});

test("real exact conversation and sponsor-domain isolation for details, edits, archive, and analytics",async()=>{
  const {getClubCommunicationById,updateClubCommunicationDraft,archiveClubCommunication,createClubCommunicationDraft}=await import("../../lib/communication/club/club-communication-service");
  const {resolveCommunicationAnalyticsAccess}=await import("../../lib/communication/analytics/communication-analytics-authorization");
  const {getClubCommunicationEngagementSummary}=await import("../../lib/communication/club/club-formal-communication-service");
  const {getCampaignEngagementSummary}=await import("../../lib/communication/campaign/campaign-engagement-service");
  const privateConversation=await db.platformCommunicationConversation.create({data:{tenantId,contextKind:"ORGANISATION",conversationKind:"DIRECT_THREAD",namedThreadSlug:"fixture-private-detail"}});
  const data={tenantId,conversationId:privateConversation.id,contextRef:{kind:"ORGANISATION",tenantId},bodyText:"Synthetic",audienceSpecJson:audienceSpec,createdByUserId:ordinary};
  await db.platformCommunication.createMany({data:[
    {...data,id:"private-club-detail",kind:"MESSAGE",status:"DRAFT"},
    {...data,id:"private-campaign-detail",kind:"CAMPAIGN",status:"DRAFT"},
    {...data,id:"private-club-published",kind:"MESSAGE",status:"PUBLISHED"},
    {...data,id:"private-campaign-published",kind:"CAMPAIGN",status:"PUBLISHED"},
  ]});
  const access=communicationId=>resolveCommunicationAnalyticsAccess({tenantId,tenantKey:tenantId,userId:ordinary,communicationId});
  for(const id of ["private-club-detail","private-campaign-detail","private-club-published","private-campaign-published"]) expect(await access(id)).toBeNull();
  await expect(getClubCommunicationById({tenantId,communicationId:"private-club-detail",viewerCanSend:true,viewerUserId:ordinary})).rejects.toThrow();
  await expect(updateClubCommunicationDraft({tenantId,communicationId:"private-club-detail",actorUserId:ordinary,bodyText:"Blocked"})).rejects.toThrow();
  await expect(archiveClubCommunication({tenantId,communicationId:"private-club-detail",actorUserId:ordinary})).rejects.toThrow();
  await expect(get("private-campaign-detail")).rejects.toThrow();
  await expect(preview("private-campaign-detail")).rejects.toThrow();
  await expect(archiveCampaign({tenantId,campaignId:"private-campaign-detail",actorUserId:ordinary})).rejects.toThrow();
  await expect(getClubCommunicationEngagementSummary({tenantId,communicationId:"private-club-published",viewerUserId:ordinary})).rejects.toThrow();
  await expect(getCampaignEngagementSummary({tenantId,campaignId:"private-campaign-published",viewerUserId:ordinary})).rejects.toThrow();
  const club=await createClubCommunicationDraft({tenantId,senderUserId:ordinary,subject:"Fictional ordinary",bodyText:"Synthetic",audienceSpec});
  expect((await getClubCommunicationById({tenantId,communicationId:club.id,viewerCanSend:true,viewerUserId:ordinary})).audienceReviewRequired).toBe(false);
  expect((await access(club.id)).canViewSummary).toBe(true);
  const commercial=await createCampaignDraft({...draft,senderUserId});
  expect(await access(commercial.id)).toBeNull();
  await expect(getClubCommunicationById({tenantId,communicationId:commercial.id,viewerCanSend:true,viewerUserId:senderUserId})).rejects.toThrow();
  expect((await db.platformCommunication.findUnique({where:{id:"private-club-detail"}})).bodyText).toBe("Synthetic");
  expect(transport.resolve).not.toHaveBeenCalled();
});

test("platform attachment metadata uses actual exact conversation and sponsor authorization, not general tenant membership",async()=>{
  const {authorizeCommunicationAttachmentAccess}=await import("../../lib/communication/attachment-authorization");
  const general=await db.platformCommunicationConversation.findFirst({where:{tenantId,contextKind:"ORGANISATION",conversationKind:"ORG_GENERAL",namedThreadSlug:""}});
  const privateThread=await db.platformCommunicationConversation.findFirst({where:{tenantId,namedThreadSlug:"fixture-private-detail"}});
  for(const [id,conversationId,orchestrationMetaJson] of [
    ["fixture-file-club",general.id,{purpose:"CLUB_INFORMATION"}],
    ["fixture-file-commercial",general.id,{purpose:"PARTNER_ADVERTISING"}],
    ["fixture-file-private",privateThread.id,{}],
  ]){
    await db.platformCommunication.create({data:{tenantId,id,conversationId,kind:"MESSAGE",status:"PUBLISHED",contextRef:{kind:"ORGANISATION",tenantId},bodyText:"Synthetic only",audienceSpecJson:audienceSpec,orchestrationMetaJson,createdByUserId:senderUserId}});
    await db.communicationAttachment.create({data:{tenantId,id,originalFilename:"fictional.pdf",sanitizedFilename:"fictional.pdf",storageKey:`communication/${tenantId}/${id}/fictional.pdf`,contentType:"application/pdf",sizeBytes:8,checksumSha256:"a".repeat(64),sourceType:"UPLOAD",lifecycleStatus:"READY",scanStatus:"CLEAN",createdByUserId:senderUserId}});
    await db.platformCommunicationAttachment.create({data:{tenantId,communicationId:id,attachmentId:id,sortOrder:0}});
  }
  const read=(attachmentId,actorUserId)=>authorizeCommunicationAttachmentAccess({tenantId,tenantKey:tenantId,attachmentId,actorUserId});
  expect((await read("fixture-file-club",ordinary)).id).toBe("fixture-file-club");
  await expect(read("fixture-file-commercial",ordinary)).rejects.toMatchObject({code:"FORBIDDEN"});
  expect((await read("fixture-file-commercial",senderUserId)).id).toBe("fixture-file-commercial");
  await expect(read("fixture-file-private",ordinary)).rejects.toMatchObject({code:"FORBIDDEN"});
  await expect(read("fixture-file-private",senderUserId)).rejects.toMatchObject({code:"FORBIDDEN"});
});
