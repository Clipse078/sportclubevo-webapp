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
