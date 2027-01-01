import { beforeEach,describe,expect,it,vi } from "vitest";
import { readPersonDirectoryWindow } from "../directory-window-reader";
import { initialDirectoryFilter } from "../directory-window";
const {people,families,images,select,transaction}=vi.hoisted(()=>({people:vi.fn(),families:vi.fn(),images:vi.fn(),select:vi.fn(),transaction:vi.fn()}));
vi.mock("../queries",()=>({getPersonDirectoryRows:people}));
vi.mock("../family-edges",()=>({familyDirectoryChildren:families}));
vi.mock("../directory-window-sql",()=>({selectStructuredDirectoryPage:select}));
vi.mock("@/lib/db/prisma",()=>({prisma:{person:{findMany:images},$transaction:transaction}}));
const rows=Array.from({length:800},(_,i)=>({id:"fixture-"+i,name:"Person "+i,email:null,imageUrl:null,isActive:true,assignments:[],trainerProfile:false}));
const db={person:{findMany:images},$queryRaw:vi.fn()};
const pageIds=rows.slice(40,80).map(p=>p.id);
const selected={ids:pageIds,family:[],total:800,page:1,pages:20,allCount:800,statusCount:800,assignedCount:0};
describe("directory page projection reader",()=>{
  beforeEach(()=>{
    vi.resetAllMocks();people.mockResolvedValue(rows);families.mockResolvedValue([]);
    select.mockResolvedValue(selected);
    transaction.mockImplementation(async(callback:(db:unknown)=>Promise<unknown>)=>callback(db));
    images.mockImplementation(async(query:{where:{id:{in:string[]}}})=>query.where.id.in.map(id=>({id,imageUrl:"/synthetic/"+id})));
  });
  it("loads detailed fields only for the exact SQL-selected page, retaining order in a snapshot",async()=>{
    people.mockResolvedValueOnce(rows.slice(40,80).map(p=>({...p,imageUrl:"/synthetic/"+p.id})).reverse());
    const result=await readPersonDirectoryWindow("club-a","2027-01-01",false,{...initialDirectoryFilter(),page:1});
    expect(transaction).toHaveBeenCalledWith(expect.any(Function),{isolationLevel:"RepeatableRead"});
    expect(select).toHaveBeenCalledWith(db,"club-a","2027-01-01",false,{...initialDirectoryFilter(),page:1});
    expect(people).toHaveBeenCalledWith("club-a","2027-01-01",false,true,{ids:pageIds,db});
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
    select.mockResolvedValueOnce({...selected,ids:[],total:0,page:0,pages:1});
    people.mockClear();
    expect((await readPersonDirectoryWindow("club-a","2027-01-01",false,initialDirectoryFilter())).rows).toEqual([]);
    expect(people).not.toHaveBeenCalled();
    select.mockClear();await expect(readPersonDirectoryWindow("club-a","2027-01-01",false,{...initialDirectoryFilter(),page:-1})).rejects.toThrow();
    expect(select).not.toHaveBeenCalled();expect(people).not.toHaveBeenCalled();
  });
  it("uses only page family labels and fails closed if an ID disappears from the bounded projection",async()=>{
    select.mockResolvedValueOnce({...selected,ids:["fixture-799"],family:[{parentId:"fixture-799",childName:"Synthetic Child"}],total:1,page:0,pages:1});
    people.mockResolvedValueOnce([rows[799]]);
    const result=await readPersonDirectoryWindow("club-a","2027-01-01",true,initialDirectoryFilter());
    expect(result.rows[0].linkedChildren).toEqual(["Synthetic Child"]);
    expect(families).not.toHaveBeenCalled();
    people.mockResolvedValueOnce([]);
    await expect(readPersonDirectoryWindow("club-a","2027-01-01",false,initialDirectoryFilter())).rejects.toThrow("Directory page changed");
  });
});
