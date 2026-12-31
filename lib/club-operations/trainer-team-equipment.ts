import {loans,type Inventory} from "./inventory";
import {available} from "./workflows";
export const TRAINER_EQUIPMENT_ARTICLE_LIMIT=1000;
export const TRAINER_EQUIPMENT_LOT_LIMIT=20000;
export type TrainerEquipmentSource={id:string;body:Pick<Inventory,"title"|"variant"|"category"|"archived"|"sample"|"stock"|"lots">};
export type TrainerEquipmentItem={id:string;title:string;category:string;quantity:number;dueGroups:{date:string|null;quantity:number}[]};
export type TrainerEquipmentResult={ok:true;items:TrainerEquipmentItem[]}|{ok:false;reason:"limit"|"invalid"};
const id=/^[\w-]{1,110}$/;
function validDate(value:string){if(value==="")return true;if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;const d=new Date(value+"T00:00:00Z");return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value;}
/** Data minimization boundary: only exact currently authorized team-season lots.
 * Legacy team-only loans, other seasons, individuals, location and private notes
 * never reach the trainer-facing return model. No stock availability inference. */
export function projectTrainerTeamEquipment(rows:readonly TrainerEquipmentSource[],team:string,season:string):TrainerEquipmentResult{
  if(!id.test(team)||!id.test(season))return {ok:false,reason:"invalid"};
  if(rows.length>TRAINER_EQUIPMENT_ARTICLE_LIMIT)return {ok:false,reason:"limit"};
  const seen=new Set<string>(),items:TrainerEquipmentItem[]=[];
  let lotCount=0;
  try{
    for(const row of rows){
      if(!id.test(row.id)||seen.has(row.id)||typeof row.body.title!=="string"||typeof row.body.category!=="string"||(row.body.variant!==undefined&&typeof row.body.variant!=="string"))return {ok:false,reason:"invalid"};
      seen.add(row.id);
      if(row.body.sample)continue;
      available(row.body.stock);
      const all=loans(row.body);lotCount+=all.length;
      if(lotCount>TRAINER_EQUIPMENT_LOT_LIMIT)return {ok:false,reason:"limit"};
      const eligible=all.filter(l=>l.holder==="team:"+team&&l.custody?.teamSeasonId===season);
      if(!eligible.length)continue;
      if(row.body.archived)return {ok:false,reason:"invalid"};
      const dates=new Map<string,number>();let quantity=0;
      for(const l of eligible){
        if(typeof l.due!=="string"||!validDate(l.due))return {ok:false,reason:"invalid"};
        quantity+=l.quantity;const sum=(dates.get(l.due)??0)+l.quantity;
        if(!Number.isSafeInteger(quantity)||!Number.isSafeInteger(sum))return {ok:false,reason:"invalid"};
        dates.set(l.due,sum);
      }
      items.push({id:row.id,title:[row.body.title,row.body.variant].filter(Boolean).join(" · "),category:row.body.category,quantity,dueGroups:Array.from(dates).sort(([a],[b])=>a===""?1:b===""?-1:a.localeCompare(b)).map(([date,quantity])=>({date:date||null,quantity}))});
    }
    return {ok:true,items:items.sort((a,b)=>a.title.localeCompare(b.title,"de")||a.id.localeCompare(b.id))};
  }catch{return {ok:false,reason:"invalid"};}
}
