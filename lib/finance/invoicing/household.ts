import {z} from "zod";
import type {Contact} from "./model";
import {applicable,quote,type Tariff} from "./pricing";

export const householdSchema=z.object({
  season:z.string().trim().min(1).max(30),
  guardian:z.string().min(1).max(100),
  recipients:z.array(z.string().max(100)).max(10).optional(),
  mode:z.enum(["Gemeinsam","Getrennt","Kombiniert"]),
  from:z.number().int().min(1).max(10),
  percent:z.number().int().min(0).max(100),
  later:z.number().int().min(0).max(100),
  fixed:z.number().int().min(0).max(99999999),
  cap:z.number().int().min(0).max(99999999),
  due:z.string().date(),
  members:z.array(z.object({
    key:z.string().regex(/^member:[\w-]+$/),
    tariff:z.string().min(1).max(44),
    role:z.enum(["normal","count","discount"])
  })).min(1).max(10)
}).refine(x=>new Set(x.members.map(m=>m.key)).size===x.members.length);
export type Household=z.infer<typeof householdSchema>;
export function choices(p:Contact,tariffs:Tariff[]){
  const matching=applicable(p,tariffs);
  if(matching.some(t=>t.kind==="Befreit"||t.kind==="Zusatz"&&t.cycle&&t.cycle!=="Saison"))return [];
  return tariffs.filter(t=>!quote(p,{batch:"x",title:"x",service:"x",amountMinor:1,rate:"none",dueOn:"2099-01-01"},{automatic:true,extras:[]},[t],false).error).map(t=>({...t,amountMinor:t.amountMinor+matching.filter(m=>m.kind==="Zusatz"&&(m.cycle??"Saison")==="Saison").reduce((s,m)=>s+m.amountMinor,0)}));
}
export function calculateFamily(input:Household, people:Contact[], rules:Tariff[]){
  const h=householdSchema.parse(input);
  const rows=h.members.map(m=>{
    const p=people.find(x=>x.key===m.key);
    const t=p&&choices(p,rules).find(x=>x.name===m.tariff);
    if(!p||!t) throw Error("Mitglied oder Tarif prüfen");
    return {...m,name:p.name,gross:t.amountMinor,net:t.amountMinor};
  }).sort((a,b)=>b.gross-a.gross||(a.key<b.key?-1:1));
  let rank=0;
  for(const r of rows){
    if(r.role==="normal") continue;
    rank++;
    if(r.role==="discount"&&rank>=h.from){
      const rate=rank===h.from?h.percent:h.later;
      r.net=Math.max(0,r.gross-(h.fixed||Math.round(r.gross*rate/100)));
    }
  }
  const before=rows.reduce((a,r)=>a+r.net,0);
  if(h.cap&&before>h.cap){
    let sum=0,allocated=0;
    for(const r of rows){
      sum+=r.net;
      const cumulative=Number((BigInt(sum)*BigInt(h.cap)+BigInt(Math.floor(before/2)))/BigInt(before));
      r.net=cumulative-allocated;
      allocated=cumulative;
    }
  }
  const buckets=new Map<string,typeof rows>();
  for(const r of rows){
    const key=h.mode==="Getrennt"?r.key:h.mode==="Gemeinsam"?"all":r.key==="member:"+h.guardian?"parent":"children";
    const group=buckets.get(key)??[];
    group.push(r);
    buckets.set(key,group);
  }
  const invoices=Array.from(buckets.values()).map(items=>({
    items,amount:items.reduce((s,r)=>s+r.net,0)
  })).filter(x=>x.amount>0);
  return {rows,invoices,gross:rows.reduce((s,r)=>s+r.gross,0),net:rows.reduce((s,r)=>s+r.net,0)};
}
