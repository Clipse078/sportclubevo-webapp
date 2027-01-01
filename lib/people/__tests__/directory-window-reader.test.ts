import { beforeEach,describe,expect,it,vi } from "vitest";
import { readPersonDirectoryWindow } from "../directory-window-reader";
import { initialDirectoryFilter } from "../directory-window";
const {people,families,images}=vi.hoisted(()=>({people:vi.fn(),families:vi.fn(),images:vi.fn()}));
vi.mock("../queries",()=>({getPersonDirectoryRows:people}));
vi.mock("../family-edges",()=>({familyDirectoryChildren:families}));
vi.mock("@/lib/db/prisma",()=>({prisma:{person:{findMany:images}}}));
const rows=Array.from({length:800},(_,i)=>({id:"fixture-"+i,name:"Person "+i,email:null,imageUrl:null,isActive:true,assignments:[],trainerProfile:false}));
describe("directory page projection reader",()=>{
  beforeEach(()=>{
    vi.resetAllMocks();people.mockResolvedValue(rows);families.mockResolvedValue([]);
    images.mockImplementation(async(query:{where:{id:{in:string[]}}})=>query.where.id.in.map(id=>({id,imageUrl:"/synthetic/"+id})));
  });
  it("loads image fields only for the exact filtered page and never returns the other 760 records",async()=>{
    const result=await readPersonDirectoryWindow("club-a","2027-01-01",false,{...initialDirectoryFilter(),page:1});
    expect(people).toHaveBeenCalledWith("club-a","2027-01-01",false,false);
    expect(families).not.toHaveBeenCalled();
    expect(images).toHaveBeenCalledWith({where:{tenantId:"club-a",id:{in:rows.slice(40,80).map(p=>p.id)}},select:{id:true,imageUrl:true}});
    expect(result.rows).toHaveLength(40);expect(result.rows[0].imageUrl).toBe("/synthetic/fixture-40");
    expect(result.total).toBe(800);expect(JSON.stringify(result)).not.toContain("fixture-799");
  });
  it("resolves the global family search before choosing a bounded image page",async()=>{
    families.mockResolvedValue([{parentId:"fixture-799",childName:"Synthetic Child"}]);
    const result=await readPersonDirectoryWindow("club-a","2027-01-01",true,{...initialDirectoryFilter(),query:"Synthetic Child",page:10});
    expect(families).toHaveBeenCalledWith("club-a","2027-01-01");
    expect(result.rows.map(p=>p.id)).toEqual(["fixture-799"]);
    expect(result.rows[0].linkedChildren).toEqual(["Synthetic Child"]);
    expect(result.page).toBe(0);expect(result.total).toBe(1);
    expect(images).toHaveBeenCalledWith({where:{tenantId:"club-a",id:{in:["fixture-799"]}},select:{id:true,imageUrl:true}});
  });
  it("does not hydrate images for zero-hit filters or invalid input",async()=>{
    expect((await readPersonDirectoryWindow("club-a","2027-01-01",false,{...initialDirectoryFilter(),query:"missing"})).rows).toEqual([]);
    expect(images).not.toHaveBeenCalled();
    people.mockClear();await expect(readPersonDirectoryWindow("club-a","2027-01-01",false,{...initialDirectoryFilter(),page:-1})).rejects.toThrow();
    expect(people).not.toHaveBeenCalled();
  });
});
