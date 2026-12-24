import {it,expect} from "vitest";
import {rearrange,byTier,visible,placements,channelApproved,orderedBoardPartners,type Partner,type Slot} from "./model";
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

it("keeps explicit publication switches authoritative, including revocation and missing column",()=>{
 const p:Partner={id:"a",name:"A",logoUrl:"https://example.org/logo.png",websiteVisible:false,infoboardVisible:false,engagements:[{id:"e",title:"Cup",firstOn:"2027-01-22",endOn:"2027-01-24",display:true}]};
 expect(channelApproved("home",p)).toBe(false);
 expect(channelApproved("home",{...p,websiteVisible:true})).toBe(true);
 expect(channelApproved("home",{...p,websiteVisible:undefined})).toBe(false);
 expect(channelApproved("board",p)).toBe(false);
 expect(channelApproved("board",{...p,infoboardVisible:undefined})).toBe(false);
 expect(channelApproved("board",{...p,infoboardVisible:null},"e")).toBe(true);
 expect(channelApproved("board",{...p,infoboardVisible:null},"foreign")).toBe(false);
 expect(channelApproved("board",{...p,infoboardVisible:true,engagements:[]})).toBe(true);
 expect(channelApproved("board",{...p,infoboardVisible:true,engagements:[]},"e")).toBe(false);
});
it("orders only preapproved tenant/day/event sponsors and never restores a revoked sponsor",()=>{
 const approved=[{id:"a",name:"A",engagements:[{id:"e"}]},{id:"c",name:"C",engagements:[]}];
 const slots=[{...list[2]},{...list[1]},{...list[0],deal:"e",from:"2027-01-22",to:"2027-01-23"},{...list[3]}];
 expect(orderedBoardPartners(slots,approved,"2027-01-23")).toEqual([{name:"C"},{name:"A"}]);
 expect(orderedBoardPartners(slots,approved,"2027-01-24")).toEqual([{name:"C"}]);
 expect(orderedBoardPartners([{...slots[2],deal:"foreign"}],approved,"2027-01-23")).toEqual([]);
 expect(orderedBoardPartners([],approved,"2027-01-23")).toEqual([]);
});
