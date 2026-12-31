import {teamKitRow,kitTargets} from "./team-kit";
import type {Inventory} from "./inventory";
export type SupplierParty={id:string;name:string;version:number};
export type DemandLine={article:string;revision:number;title:string;teamSeasonId:string;team:string;season:string;shortage:number;free:number;net:number};
export type SeasonScope={id:string;teamId:string;team:string;season:string};
export type Choice={article:string;revision:number;teamSeasonId:string;quantity:number;supplierId:string;supplierVersion:number};
export function demandLines(rows:{id:string;revision:number;body:Inventory}[],seasons:SeasonScope[]):DemandLine[]{
  const bySeason=new Map(seasons.map(s=>[s.id,s]));
  const result:DemandLine[]=[];
  for(const {id,revision,body} of rows){
    if(body.archived||body.sample||(body.trackingMode??"quantity")!=="quantity")continue;
    const lines=kitTargets(body).flatMap(target=>{
      const scope=bySeason.get(target.teamSeasonId);
      if(!scope)return [];
      const item=teamKitRow(body,scope.teamId,scope.id);
      return item.shortage?[{article:id,revision,title:[body.title,body.variant].filter(Boolean).join(" · "),teamSeasonId:scope.id,team:scope.team,season:scope.season,shortage:item.shortage,free:item.free,net:0}]:[];
    });
    const net=Math.max(0,lines.reduce((sum,row)=>sum+row.shortage,0)-(lines[0]?.free??0));
    if(net>0)result.push(...lines.map(line=>({...line,net})));
    if(result.length>2000)throw Error("Zu viele Bedarfslinien");
  }
  return result.sort((a,b)=>a.title.localeCompare(b.title,"de")||a.team.localeCompare(b.team,"de")||a.teamSeasonId.localeCompare(b.teamSeasonId));
}
const validId=(s:unknown):s is string=>typeof s==="string"&&/^[\w-]{1,110}$/.test(s);
const integer=(n:unknown):n is number=>typeof n==="number"&&Number.isSafeInteger(n)&&n>0&&n<=9999999;
export function buildSupplierDraft(lines:DemandLine[],suppliers:SupplierParty[],choices:Choice[]){
  if(!Array.isArray(choices)||choices.length<1||choices.length>100)throw Error("Auswahl prüfen");
  const byLine=new Map(lines.map(l=>[l.article+":"+l.teamSeasonId,l]));
  const bySupplier=new Map(suppliers.map(s=>[s.id,s]));
  const seen=new Set<string>();const totals=new Map<string,number>();const articleSuppliers=new Map<string,string>();
  const groups=new Map<string,{supplier:SupplierParty;lines:(DemandLine&{quantity:number})[]}>();
  for(const c of choices){
    if(!c||!validId(c.article)||!validId(c.teamSeasonId)||!validId(c.supplierId)||!integer(c.revision)||!integer(c.supplierVersion)||!integer(c.quantity))throw Error("Auswahl prüfen");
    const key=c.article+":"+c.teamSeasonId,l=byLine.get(key),supplier=bySupplier.get(c.supplierId);
    if(!l||!supplier||l.revision!==c.revision||supplier.version!==c.supplierVersion||c.quantity>l.shortage||seen.has(key))throw Error("Bedarf oder Lieferant geändert");
    const count=(totals.get(l.article)??0)+c.quantity;
    if(count>l.net)throw Error("Lagerbestand zuerst einplanen");
    if(articleSuppliers.has(l.article)&&articleSuppliers.get(l.article)!==supplier.id)throw Error("Ein Lieferant je Artikel");
    seen.add(key);totals.set(l.article,count);articleSuppliers.set(l.article,supplier.id);
    const group=groups.get(supplier.id)??{supplier,lines:[]};
    group.lines.push({...l,quantity:c.quantity});groups.set(supplier.id,group);
  }
  return [...groups.values()].map(group=>{
    const products=new Map<string,{article:string;title:string;quantity:number}>();
    for(const line of group.lines){
      const p=products.get(line.article)??{article:line.article,title:line.title,quantity:0};
      p.quantity+=line.quantity;products.set(line.article,p);
    }
    // External-facing preview contains products and quantities only. No team,
    // staff, budget, internal notes, recipient or sending channel.
    return {...group,products:[...products.values()].map(({title,quantity})=>({title,quantity}))};
  });
}
export type SupplierDraft=ReturnType<typeof buildSupplierDraft>;
