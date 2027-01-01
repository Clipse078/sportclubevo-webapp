import { beforeEach,describe,expect,it,vi } from "vitest";
import { readPersonDirectoryWindow } from "../directory-window-reader";
import { initialDirectoryFilter } from "../directory-window";
const {people,families,images,select,mapRows,raw}=vi.hoisted(()=>({people:vi.fn(),families:vi.fn(),images:vi.fn(),select:vi.fn(),mapRows:vi.fn(),raw:vi.fn()}));
vi.mock("../queries",()=>({getPersonDirectoryRows:people,mapDirectoryRows:mapRows}));
vi.mock("../family-edges",()=>({familyDirectoryChildren:families}));
vi.mock("../directory-window-sql",()=>({selectStructuredDirectoryPage:select}));
vi.mock("@/lib/db/prisma",()=>({prisma:{person:{findMany:images},$queryRaw:raw}}));
const rows=Array.from({length:800},(_,i)=>({id:"fixture-"+i,name:"Person "+i,email:null,imageUrl:null,isActive:true,assignments:[],trainerProfile:false}));
const db={person:{findMany:images},$queryRaw:raw};
const details=(items:typeof rows)=>items.map(p=>({...p,personMemberships:[],imageUrl:"/synthetic/"+p.id}));
const pageIds=rows.slice(40,80).map(p=>p.id);
const selected={ids:pageIds,details:details(rows.slice(40,80)),family:[],total:800,page:1,pages:20,allCount:800,statusCount:800,assignedCount:0};
describe("directory page projection reader",()=>{
  beforeEach(()=>{
    vi.resetAllMocks();people.mockResolvedValue(rows);families.mockResolvedValue([]);
    select.mockResolvedValue(selected);
    mapRows.mockImplementation((_tenant:string,items:typeof rows)=>items.map(({id,name,email,imageUrl,isActive,assignments,trainerProfile})=>({id,name,email,imageUrl,isActive,assignments,trainerProfile})));
    images.mockImplementation(async(query:{where:{id:{in:string[]}}})=>query.where.id.in.map(id=>({id,imageUrl:"/synthetic/"+id})));
  });
  it("maps the bounded SQL page directly with no second Prisma hydration, retaining exact order",async()=>{
    const result=await readPersonDirectoryWindow("club-a","2027-01-01",false,{...initialDirectoryFilter(),page:1});
    expect(select).toHaveBeenCalledWith(db,"club-a","2027-01-01",false,{...initialDirectoryFilter(),page:1});
    expect(mapRows).toHaveBeenCalledWith("club-a",selected.details,false,true);
    expect(people).not.toHaveBeenCalled();
    expect(families).not.toHaveBeenCalled();expect(images).not.toHaveBeenCalled();
    expect(result.rows).toHaveLength(40);expect(result.rows[0].imageUrl).toBe("/synthetic/fixture-40");
    expect(result.total).toBe(800);expect(JSON.stringify(result)).not.toContain("fixture-799");
  });
  it("resolves the global family text search before choosing a bounded image page",async()=>{
    families.mockResolvedValue([{parentId:"fixture-799",childName:"Synthetic Child"}]);
    const result=await readPersonDirectoryWindow("club-a","2027-01-01",true,{...initialDirectoryFilter(),query:"Synthetic Child",page:10});
    expect(families).toHaveBeenCalledWith("club-a","2027-01-01");
    expect(result.rows.map(p=>p.id)).toEqual(["fixture-799"]);
    expect(result.rows[0].linkedChildren).toEqual(["Synthetic Child"]);
    expect(result.page).toBe(0);expect(result.total).toBe(1);
    expect(images).toHaveBeenCalledWith({where:{tenantId:"club-a",id:{in:["fixture-799"]}},select:{id:true,imageUrl:true}});
    expect(select).not.toHaveBeenCalled();
  });
  it("does not hydrate zero-hit filters or invalid input",async()=>{
    expect((await readPersonDirectoryWindow("club-a","2027-01-01",false,{...initialDirectoryFilter(),query:"missing"})).rows).toEqual([]);
    expect(images).not.toHaveBeenCalled();
    select.mockResolvedValueOnce({...selected,ids:[],details:[],total:0,page:0,pages:1});
    people.mockClear();
    expect((await readPersonDirectoryWindow("club-a","2027-01-01",false,initialDirectoryFilter())).rows).toEqual([]);
    expect(people).not.toHaveBeenCalled();
    select.mockClear();await expect(readPersonDirectoryWindow("club-a","2027-01-01",false,{...initialDirectoryFilter(),page:-1})).rejects.toThrow();
    expect(select).not.toHaveBeenCalled();expect(people).not.toHaveBeenCalled();
  });
  it("uses only page family labels and fails closed if an ID disappears from the bounded projection",async()=>{
    select.mockResolvedValueOnce({...selected,ids:["fixture-799"],details:details([rows[799]]),family:[{parentId:"fixture-799",childName:"Synthetic Child"}],total:1,page:0,pages:1});
    const result=await readPersonDirectoryWindow("club-a","2027-01-01",true,initialDirectoryFilter());
    expect(result.rows[0].linkedChildren).toEqual(["Synthetic Child"]);
    expect(families).not.toHaveBeenCalled();
    mapRows.mockReturnValueOnce([]);
    await expect(readPersonDirectoryWindow("club-a","2027-01-01",false,initialDirectoryFilter())).rejects.toThrow("Directory page changed");
  });
});
