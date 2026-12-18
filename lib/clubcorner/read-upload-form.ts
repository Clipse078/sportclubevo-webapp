import {CLUBCORNER_UPLOAD_LIMIT,clubcornerSelection} from "./upload-contract";
/** Caller must authenticate before invoking this bounded form reader. */
export async function readClubcornerUploadForm(data:FormData){
   const memberFiles=data.getAll("members"),playerFiles=data.getAll("players");
   const members=memberFiles[0],players=playerFiles[0];
   if(memberFiles.length!==1||playerFiles.length!==1||!(members instanceof File)||!(players instanceof File)||!members.name.toLowerCase().endsWith(".csv")||!players.name.toLowerCase().endsWith(".csv")||members.size+players.size>CLUBCORNER_UPLOAD_LIMIT)throw Error("Invalid Clubcorner upload size");
   const rawChoices=data.getAll("teamChoices");
   if(rawChoices.length>1||rawChoices.length===1&&(typeof rawChoices[0]!=="string"||Buffer.byteLength(rawChoices[0],"utf8")>100000))throw Error("Invalid Clubcorner team choices");
   let teamChoices:unknown=[];
   if(rawChoices.length)try{teamChoices=JSON.parse(rawChoices[0] as string);}catch{throw Error("Invalid Clubcorner team choices");}
   const rawDetails=data.getAll("detailChoices"),rawQuery=data.getAll("guardianQuery");
   if(rawDetails.length>1||rawDetails.length===1&&(typeof rawDetails[0]!=="string"||Buffer.byteLength(rawDetails[0],"utf8")>100000)||rawQuery.length>1||rawQuery.length===1&&(typeof rawQuery[0]!=="string"||rawQuery[0].length>100))throw Error("Invalid Clubcorner detail choices");
   let detailChoices:unknown=undefined;
   if(rawDetails.length)try{detailChoices=JSON.parse(rawDetails[0] as string);}catch{throw Error("Invalid Clubcorner detail choices");}
   const rawRoles=data.getAll("roleChoices");
   if(rawRoles.length>1||rawRoles.length===1&&(typeof rawRoles[0]!=="string"||Buffer.byteLength(rawRoles[0],"utf8")>100000))throw Error("Invalid Clubcorner role choices");
   const metadataBytes=[rawChoices[0],rawDetails[0],rawRoles[0]].reduce<number>((n,value)=>n+(typeof value==="string"?Buffer.byteLength(value,"utf8"):0),0);
   if(metadataBytes>200000)throw Error("Invalid Clubcorner role choices");
   let roleChoices:unknown=undefined;
   if(rawRoles.length)try{roleChoices=JSON.parse(rawRoles[0] as string);}catch{throw Error("Invalid Clubcorner role choices");}
   const rawContactMode=data.getAll("contactMode");
   const rawHold=data.getAll("holdUnresolved");
   if(rawHold.length>1||rawHold.length===1&&!["true","false"].includes(rawHold[0] as string))throw Error("Invalid Clubcorner hold review");
   if(rawContactMode.length>1||rawContactMode.length===1&&(typeof rawContactMode[0]!=="string"||!["new-only","fill-empty"].includes(rawContactMode[0])))throw Error("Invalid import contact mode");
   const rawSelection=data.getAll("selection");
   if(rawSelection.length>1)throw Error("Invalid Clubcorner hold review");
   const selection=clubcornerSelection(rawSelection[0],rawHold[0]==="true");
   return {selection,holdUnresolved:rawHold[0]==="true",contactMode:rawContactMode[0],roleChoices,detailChoices,guardianQuery:rawQuery[0],members:new Uint8Array(await members.arrayBuffer()),players:new Uint8Array(await players.arrayBuffer()),teamChoices};
}
