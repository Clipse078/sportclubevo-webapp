import {it,expect} from "vitest";
import {rearrange,byTier,visible,placements,type Slot} from "./model";
const list:Slot[]=["a","b","c","d"].map((id,i)=>({id,tier:i===3?"Hauptsponsor":"Partner",locked:i===1,from:"",to:"",deal:"",scale:100,url:"https://example.org"}));
it("preserves locked slots during manual moves and rank sorting",()=>{
 expect(rearrange(list,0,3).map(x=>x.id)).toEqual(["c","b","d","a"]);
 expect(rearrange(list,1,3)).toBe(list);
 expect(byTier(list)[1]).toBe(list[1]);
});
it("rejects duplicates, multiple main sponsors, invalid dates and unsafe links",()=>{
 expect(placements.safeParse(list).success).toBe(true);
 for(const patch of [{id:"b"},{tier:"Hauptsponsor"},{from:"2027-02-30"},{url:"javascript:void(0)"}])
 expect(placements.safeParse([{...list[0],...patch},...list.slice(1)]).success).toBe(false);
});
it("intersects engagement and placement dates inclusively",()=>{
 const p={id:"a",name:"A",logoUrl:null,engagements:[{id:"e",title:"Cup",firstOn:"2027-01-22",endOn:"2027-01-24",display:false}]};
 const x={...list[0],deal:"e",to:"2027-01-23"};
 expect([21,22,23,24].map(day=>visible(x,p,"2027-01-"+day))).toEqual([false,true,true,false]);
 expect(visible(x,{...p,id:"b"},"2027-01-22")).toBe(false);
});
