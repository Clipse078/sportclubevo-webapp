import {z} from "zod";

export const channels = {
  home:"Startseite", directory:"Sponsorenübersicht", board:"Infoboard",
  "marcel-fischer-cup-2027":"Marcel Fischer Cup 2027", "bgv-cup-2027":"BGV-Cup 2027"
};
export type Channel = keyof typeof channels;
export const channel=z.enum(["home","directory","board","marcel-fischer-cup-2027","bgv-cup-2027"]);
export const tiers=["Hauptsponsor","Premium","Partner","Unterstützer"] as const;
const date=z.union([z.literal(""),z.string().date()]);
export function safeUrl(value:string){
 try {const u=new URL(value);return u.protocol==="https:"&&!u.username&&!u.password;}catch{return false;}
}
export const placements=z.array(z.object({
 id:z.string().min(1).max(128),locked:z.boolean(),tier:z.enum(tiers),
 scale:z.number().int().min(60).max(140),url:z.string().max(500).refine(x=>!x||safeUrl(x)),
 from:date,to:date,deal:z.string().max(128)
}).refine(x=>!x.from||!x.to||x.from<=x.to)).max(300)
.refine(xs=>new Set(xs.map(x=>x.id)).size===xs.length&&xs.filter(x=>x.tier==="Hauptsponsor").length<=1);
export type Slot=z.infer<typeof placements>[number];
export type Partner={id:string;name:string;logoUrl:string|null;websiteVisible?:boolean;infoboardVisible?:boolean|null;engagements:{id:string;title:string;firstOn:string;endOn:string;display:boolean}[]};
export function rearrange(rows:Slot[],from:number,to:number){
 if(!rows[from]||!rows[to]||rows[from].locked||rows[to].locked||from===to)return rows;
 const free=rows.filter(x=>!x.locked);
 free.splice(free.indexOf(rows[to]),0,...free.splice(free.indexOf(rows[from]),1));
 let i=0;
 return rows.map(x=>x.locked?x:free[i++]);
}
export function byTier(rows:Slot[]){
 const free=rows.filter(x=>!x.locked).sort((a,b)=>tiers.indexOf(a.tier)-tiers.indexOf(b.tier));
 let i=0;
 return rows.map(x=>x.locked?x:free[i++]);
}
export function visible(x:Slot,p:Partner|undefined,day:string){
 if(!p||p.id!==x.id||(x.from&&x.from>day)||(x.to&&x.to<day))return false;
 return !x.deal||p.engagements.some(d=>d.id===x.deal&&d.firstOn<=day&&day<=d.endOn);
}

export function supportsChannel(key:string,c:string){
 return !c.endsWith("-2027")||key==="fc-allschwil";
}

/** Studio placement is an additional restriction, never a publication grant. */
export function channelApproved(c:Channel,p:Partner|undefined,deal=""){
 if(!p)return false;
 if(c!=="board")return p.websiteVisible===true;
 if(p.infoboardVisible===false||p.infoboardVisible===undefined)return false;
 if(p.infoboardVisible===true&&!deal)return true;
 return p.engagements.some(d=>d.display&&(!deal||d.id===deal));
}
export function orderedBoardPartners(items:Slot[],approved:{id:string;name:string;engagements:{id:string}[]}[],day:string){
 const lookup=new Map(approved.map(p=>[p.id,p]));
 return items.flatMap(x=>{
 const p=lookup.get(x.id);
 return p&&(!x.deal||p.engagements.some(e=>e.id===x.deal))&&(!x.from||x.from<=day)&&(!x.to||day<=x.to)?[{name:p.name}]:[];
 });
}
