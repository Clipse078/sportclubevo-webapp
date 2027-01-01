import {prisma} from "@/lib/db/prisma";
import {parseScreen1StudioJson} from "./screen1-studio-types";
import {readDesign} from "./display-design";

function original(json?:string|null){
  try{
    const value=JSON.parse(json||"{}")?.individualLayout;
    if(!value || ![null,"LIGHT","DARK"].includes(value.theme))return null;
    return {theme:value.theme as string|null,design:readDesign(value.design)??undefined};
  }catch{return null}
}
export function hasSharedLayout(json?:string|null){return original(json)!==null}

// Snapshot only the visual settings. Card overrides and weather belong to each board.
export async function saveLayout(tenantId:string,id:string,sync:boolean,wasShared:boolean,
  json:string,theme:"LIGHT"|"DARK",weather?:boolean){
  const incoming=parseScreen1StudioJson(json);
  return prisma.$transaction(async tx=>{
    const rows=await tx.infoboard.findMany({where:{tenantId},select:{id:true,displayTheme:true,screen1StudioJson:true}});
    const source=rows.find(row=>row.id===id);
    if(!source || wasShared!==hasSharedLayout(source.screen1StudioJson))return false;
    if(!wasShared && rows.some(row=>hasSharedLayout(row.screen1StudioJson)))return false;
    for(const row of rows){
      const selected=row.id===id;
      const backup=original(row.screen1StudioJson);
      if(!selected && !sync && !backup)continue;
      const local=parseScreen1StudioJson(row.screen1StudioJson);
      const restore=!sync && backup;
      const individualLayout=sync?(backup??{theme:row.displayTheme,design:local.design}):undefined;
      const config={cardOverrides:selected?incoming.cardOverrides:local.cardOverrides,
        design:restore?restore.design:incoming.design,individualLayout};
      await tx.infoboard.update({where:{id:row.id,tenantId},data:{
        displayTheme:restore?restore.theme:theme,screen1StudioJson:JSON.stringify(config),
        ...(selected && weather!==undefined?{headerShowWeather:weather}:{})
      }});
    }
    return true;
  },{isolationLevel:"Serializable"});
}
