import {it,expect,vi} from "vitest";
import {loadClubcornerUploadSnapshot} from "../upload-snapshot";
import type {PrismaClient} from "@prisma/client";
it("loads only tenant-scoped active seasonal sources in a read snapshot",async()=>{
 const tx={orgUnit:{findMany:vi.fn(async()=>[])},personMembership:{findMany:vi.fn(async()=>[])},guardianRelationship:{findMany:vi.fn(async()=>[])},teamSeason:{findMany:vi.fn(async()=>[])},person:{findMany:vi.fn(async()=>[])}};
 const transaction=vi.fn(async(cb:(value:typeof tx)=>unknown)=>cb(tx));
 const db={$transaction:transaction} as unknown as Pick<PrismaClient,"$transaction">;
 const result=await loadClubcornerUploadSnapshot(db,"tenant-a");
 expect(result).toMatchObject({tenantId:"tenant-a",teams:[],people:[]});
 expect(tx.teamSeason.findMany).toHaveBeenCalledWith(expect.objectContaining({where:{team:{tenantId:"tenant-a",isActive:true},season:{isActive:true},status:"ACTIVE"}}));
 expect(tx.person.findMany).toHaveBeenCalledWith(expect.objectContaining({where:{tenantId:"tenant-a"}}));
 expect(tx.personMembership.findMany).toHaveBeenCalledWith(expect.objectContaining({where:{tenantId:"tenant-a",person:{tenantId:"tenant-a"}}}));
 expect(tx.guardianRelationship.findMany).toHaveBeenCalledWith(expect.objectContaining({where:{tenantId:"tenant-a",childPerson:{tenantId:"tenant-a"},guardianPerson:{tenantId:"tenant-a"}}}));
 expect(tx.orgUnit.findMany).toHaveBeenCalledWith(expect.objectContaining({where:{tenantId:"tenant-a",status:"ACTIVE",archivedAt:null}}));
 expect(transaction).toHaveBeenCalledWith(expect.any(Function),{isolationLevel:"RepeatableRead",timeout:15000});
});
