import {beforeEach,afterEach,it,expect,vi} from "vitest";
import {confirmClubcorner} from "@/app/(admin)/dashboard/mitglieder/import-actions";
import {revalidatePath} from "next/cache";
import {memberHeaders,playerHeaders} from "../parse-exports";
const {access,permission,persist,load}=vi.hoisted(()=>({access:vi.fn(),permission:vi.fn(),persist:vi.fn(),load:vi.fn()}));
vi.mock("@/lib/people/member-import-service",()=>({importAccess:access,runMemberImport:vi.fn()}));
vi.mock("@/lib/permissions/resolve-request-any-permission",()=>({resolveRequestAnyPermission:permission}));
vi.mock("@/lib/clubcorner/persist-member-graph",()=>({persistClubcornerMemberGraph:persist}));
vi.mock("@/lib/clubcorner/upload-snapshot",()=>({loadClubcornerUploadSnapshot:load}));
vi.mock("@/lib/tenants/active-tenant",()=>({getActiveTenant:vi.fn(async()=>({id:"tenant-a",timezone:"UTC"}))}));
vi.mock("@/lib/db/prisma",()=>({prisma:{clubcornerImportRun:{findMany:async()=>[]}}}));vi.mock("next/cache",()=>({revalidatePath:vi.fn()}));
const digest="a".repeat(64);
beforeEach(()=>{
 vi.clearAllMocks();access.mockResolvedValue({tenantId:"tenant-a",actorUserId:"authenticated-actor",today:"2026-12-14"});permission.mockResolvedValue({kind:"granted"});
 vi.stubEnv("VERCEL_ENV","preview");vi.stubEnv("VERCEL_GIT_COMMIT_REF","feature/clubcorner-consent");vi.stubEnv("SCE_CLUBCORNER_ACCEPTANCE_ENABLED","true");
 vi.stubEnv("DATABASE_URL","postgresql://test:test@ep-qa.eu.neon.tech/sce_clubcorner_acceptance_ci");
 vi.stubEnv("SCE_CLUBCORNER_ACCEPTANCE_TARGET",JSON.stringify({tenantId:"tenant-a",clubNumber:"3502",databaseHost:"ep-qa.eu.neon.tech",databaseName:"sce_clubcorner_acceptance_ci"}));
 load.mockResolvedValue({tenantId:"tenant-a",apiSeasonId:2027,teams:[],mappings:[],people:[],orgUnits:[]});
 persist.mockImplementation(async(_db,_context,_graph,value)=>({digest,committed:Boolean(value),replayed:false,issues:[],people:1}));
});
afterEach(()=>vi.unstubAllEnvs());
function form(){
 const data=new FormData(),values:Record<number,string>={0:"Example",2:"Synthetic",4:"001",11:"source@example.invalid",24:"2000-01-01"};
 data.set("members",new File([memberHeaders.join(";")+"\n"+memberHeaders.map((_,i)=>values[i]??"").join(";")],"members.csv"));
 data.set("players",new File([playerHeaders.join(";")],"players.csv"));return data;
}
it("requires fresh person and organisation permissions before reading files",async()=>{
 permission.mockResolvedValue({kind:"forbidden"});const read=vi.fn(),result=await confirmClubcorner("tenant-a",{getAll:read} as unknown as FormData);
 expect(result.ok).toBe(false);expect(read).not.toHaveBeenCalled();expect(persist).not.toHaveBeenCalled();
});
it("blocks production or unbound database execution before reading files",async()=>{
 vi.stubEnv("VERCEL_ENV","production");const read=vi.fn(),result=await confirmClubcorner("tenant-a",{getAll:read} as unknown as FormData,digest);
 expect(result.ok).toBe(false);expect(read).not.toHaveBeenCalled();expect(load).not.toHaveBeenCalled();expect(persist).not.toHaveBeenCalled();
});
it("uses server actor source namespace and graph on review and confirmation",async()=>{
 const data=form();data.set("graph",JSON.stringify({actorUserId:"forged",clubNumber:"999",entries:[]}));
 const reviewed=await confirmClubcorner("tenant-a",data);expect(reviewed.ok).toBe(true);expect(persist).toHaveBeenLastCalledWith(expect.anything(),{tenantId:"tenant-a",actorUserId:"authenticated-actor",today:"2026-12-14",clubNumber:"3502"},expect.objectContaining({entries:[expect.objectContaining({member:expect.objectContaining({personId:"001"})})]}),"");
 expect(revalidatePath).not.toHaveBeenCalled();
 const result=await confirmClubcorner("tenant-a",data,digest);expect(result.ok).toBe(true);if(result.ok)expect(result.result.committed).toBe(true);
 expect(revalidatePath).toHaveBeenCalledTimes(3);
 expect(revalidatePath).toHaveBeenNthCalledWith(1,"/dashboard","layout");
 expect(revalidatePath).toHaveBeenNthCalledWith(2,"/dashboard");
 expect(revalidatePath).toHaveBeenNthCalledWith(3,"/dashboard/finance/budget");
});
it("rejects a stale confirmation without a confirmed write",async()=>{
 const result=await confirmClubcorner("tenant-a",form(),"b".repeat(64));expect(result.ok).toBe(false);expect(persist).toHaveBeenCalledTimes(1);expect(persist.mock.calls[0][3]).toBe("");
 if(!result.ok)expect("resetConfirmation" in result&&result.resetConfirmation).toBe(true);
});
it("rejects duplicate, unsupported and unacknowledged selections before snapshot or persistence",async()=>{
 for(const values of [["active","staff"],["unknown"],["staff"]]){
  const input=form();
  if(values[0]!=="staff")input.set("holdUnresolved","true");
  for(const value of values)input.append("selection",value);
  expect((await confirmClubcorner("tenant-a",input)).ok).toBe(false);
 }
 expect(load).not.toHaveBeenCalled();expect(persist).not.toHaveBeenCalled();
});
