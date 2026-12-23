import {beforeEach,expect,it,vi} from "vitest";
const db=vi.hoisted(()=>({$queryRaw:vi.fn(),sponsorOrganisation:{findMany:vi.fn()}}));
vi.mock("server-only",()=>({}));
vi.mock("@/lib/db/prisma",()=>({prisma:db}));
import {displayPartners,websitePartners} from "@/lib/sponsoring/engagements/read";
beforeEach(()=>{vi.resetAllMocks();db.$queryRaw.mockResolvedValue([{ok:true}]);db.sponsorOrganisation.findMany.mockResolvedValue([]);});
it("explicit approval supersedes legacy engagement-scoped rules; archive/other tenants excluded",async()=>{
 await displayPartners("club-a",["cup"],"2027-01-23");
 expect(db.sponsorOrganisation.findMany).toHaveBeenCalledWith(expect.objectContaining({where:{tenantId:"club-a",status:"ACTIVE",OR:[{infoboardVisible:true},{infoboardVisible:null,engagements:{some:expect.objectContaining({tenantId:"club-a",display:true,firstOn:{lte:"2027-01-23"},endOn:{gte:"2027-01-23"}})}}]},select:{name:true}}));
});
it("website projection contains only approved active sponsor public fields",async()=>{
 await websitePartners("club-a");
 expect(db.sponsorOrganisation.findMany).toHaveBeenCalledWith(expect.objectContaining({where:{tenantId:"club-a",status:"ACTIVE",websiteVisible:true},select:{name:true,logoUrl:true,websiteUrl:true,labels:true}}));
});

it("uses only the existing time/event publication rule when the new column is absent",async()=>{
 db.sponsorOrganisation.findMany.mockRejectedValueOnce({code:"P2022",message:"The column `SponsorOrganisation.infoboardVisible` does not exist.",meta:{modelName:"SponsorOrganisation"}});
 db.sponsorOrganisation.findMany.mockResolvedValueOnce([{name:"Legacy sponsor"}]);
 expect(await displayPartners("club-a",["cup"],"2027-01-23")).toEqual([{name:"Legacy sponsor"}]);
 expect(db.sponsorOrganisation.findMany).toHaveBeenLastCalledWith(expect.objectContaining({where:{tenantId:"club-a",status:"ACTIVE",engagements:{some:expect.objectContaining({tenantId:"club-a",display:true,firstOn:{lte:"2027-01-23"},endOn:{gte:"2027-01-23"}})}},select:{name:true}}));
});
it("fails closed for website publication before migration and propagates unrelated errors",async()=>{
 db.sponsorOrganisation.findMany.mockRejectedValueOnce({code:"P2022",message:"The column `SponsorOrganisation.websiteVisible` does not exist."});
 expect(await websitePartners("club-a")).toEqual([]);
 const other={code:"P2022",message:"The column `Event.infoboardVisible` does not exist."};
 db.sponsorOrganisation.findMany.mockRejectedValueOnce(other);
 await expect(displayPartners("club-a",["cup"],"2027-01-23")).rejects.toBe(other);
 expect(db.sponsorOrganisation.findMany).toHaveBeenCalledTimes(2);
});
