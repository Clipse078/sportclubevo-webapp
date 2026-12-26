export const types = { text:"Text", number:"Zahl", date:"Datum", check:"Bestätigung", choice:"Auswahl" };
export type Question = { label:string; type:keyof typeof types; required:boolean; options:string[] };
export type Definition = { title:string; instructions:string; fields:Question[]; archived:boolean };
export type Template = { id:string; version:number; definition:Definition };
export type ResponseSheet = { template:Template; answers:string[]; acknowledged?:boolean };
function read(data:FormData,name:string,length:number) {
  if(data.getAll(name).length>1)throw Error("Mehrfachwert");
  const value=data.get(name)??"";
  if(typeof value!=="string" || value.length>length || value.includes("\0"))throw Error("Ungültiger Wert");
  return value.trim();
}
export function definition(data:FormData):Definition {
  const title=read(data,"title",100), instructions=read(data,"instructions",1500);
  if(!title || !instructions)throw Error("Titel und Hinweise ausfüllen.");
  // Never silently drop a row. Responses refer to questions by position.
  for(const key of data.keys()){
    if(/^(label|type|options|required)/.test(key) && !/^(label|type|options|required)([0-9]|1[0-9])$/.test(key))
      throw Error("Höchstens 20 Felder verwenden.");
  }
  const fields:Question[]=[];
  for(let i=0;i<20;i++){
    if(!["label","type","options","required"].some(k=>data.has(k+i)))continue;
    if(i!==fields.length)throw Error("Reihenfolge der Felder prüfen.");
    const label=read(data,"label"+i,120);
    if(!label)throw Error(`Feld ${i+1} benennen oder entfernen.`);
    const type=read(data,"type"+i,12) as Question["type"];
    if(!Object.hasOwn(types,type) || (type!=="choice" && data.has("options"+i)))throw Error(`Typ von Feld ${i+1} prüfen.`);
    if(fields.some(f=>f.label===label))throw Error(`Feld ${i+1} eindeutig benennen.`);
    const options=type==="choice"?read(data,"options"+i,500).split("|").map(s=>s.trim()):[];
    if(type==="choice" && (options.length<2 || options.includes("") || new Set(options).size!==options.length))
      throw Error(`Feld ${i+1} braucht mindestens zwei unterschiedliche Optionen ohne leere Einträge.`);
    const required=data.has("required"+i);
    if(required && read(data,"required"+i,2)!=="on")throw Error(`Pflichtangabe für Feld ${i+1} prüfen.`);
    fields.push({label,type,options,required});
  }
  if(!fields.length)throw Error("Mindestens ein Feld hinzufügen.");
  return {title,instructions,fields,archived:false};
}
// Compare validated definitions by position, as stored answers are positional.
// PostgreSQL JSONB can reorder object keys. Never compare stringified objects.
export function templateChanges(before:Definition,after:Definition){
  const changes:string[]=[];
  if(before.title!==after.title)changes.push("Titel");
  if(before.instructions!==after.instructions)changes.push("Hinweise");
  for(let i=0;i<Math.max(before.fields.length,after.fields.length);i++){
    const a=before.fields[i],b=after.fields[i];
    const field="Feld "+(i+1);
    if(!a||!b){changes.push(field+(a?" entfernt":" hinzugefügt"));continue}
    const differences:string[]=[];
    if(a.label!==b.label)differences.push("Bezeichnung");
    if(a.type!==b.type)differences.push("Typ");
    if(a.required!==b.required)differences.push(b.required?"neu erforderlich":"neu optional");
    if(a.options.length!==b.options.length||a.options.some((v,j)=>v!==b.options[j]))differences.push("Auswahl");
    if(differences.length)changes.push(field+" · "+differences.join(", "));
  }
  return changes;
}

export type TemplateEvent={version:number;when:string;iso:string;author:string;changes:string[]};
export function versionSummary(row:Template,previous?:Template){
  if(row.version===1)return ["Vorlage erstellt"];
  if(!previous||previous.version!==row.version-1||previous.id!==row.id)return ["Vergleich nicht verfügbar"];
  const changes=templateChanges(previous.definition,row.definition);
  if(previous.definition.archived!==row.definition.archived)
    changes.unshift(row.definition.archived?"Archiviert":"Wiederhergestellt");
  return changes.length?changes:["Keine inhaltlichen Änderungen"];
}

export function answers(template:Template,data:FormData,partial=false):ResponseSheet {
  const result=template.definition.fields.map((field,i)=>{
    const value=read(data,"answer"+i,800);
    if(!value && (partial || !field.required))return "";
    if(!value)throw Error("Pflichtfeld fehlt");
    if(field.type==="check" && value!=="yes")throw Error("Bestätigung fehlt");
    if(field.type==="number" && !/^-?\d{1,12}([.]\d{1,5})?$/.test(value))throw Error("Zahl prüfen");
    if(field.type==="date" && (!/^\d{4}-\d{2}-\d{2}$/.test(value) ||
      !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0,10)!==value))throw Error("Datum prüfen");
    if(field.type==="choice" && !field.options.includes(value))throw Error("Auswahl prüfen");
    return value;
  });
  return {template,answers:result};
}

// A full-length answer array can still be an unfinished draft.
// Always validate against the assigned snapshot, even after a template update.
export function completeSheet(sheet:ResponseSheet) {
  if(sheet.acknowledged!==true || sheet.answers.length!==sheet.template.definition.fields.length)return false;
  const fields=new FormData();
  for(const [i,v] of sheet.answers.entries()){
    if(typeof v!=="string")return false;
    fields.set("answer"+i,v);
  }
  try {answers(sheet.template,fields);return true} catch {return false}
}

// One independent, private response per target. Never default to an entire
// role, team or directory when the user leaves a selection blank.
export const assignmentLimit=25;
export function assignmentTargets(data:FormData,actor:string) {
  const ids=data.getAll("owner");
  const mode=data.getAll("batch");
  if(mode.length>1||mode.length===1&&mode[0]!=="yes")return null;
  if(!ids.length||ids.length>(mode.length?assignmentLimit:1))return null;
  const owners=new Set<string>();
  for(const id of ids){
    if(typeof id!=="string"||!id||id.length>120||id!==id.trim()||/[\u0000-\u001f]/.test(id)||
      owners.has(id)||(mode.length&&id===actor))return null;
    owners.add(id);
  }
  return Array.from(owners);
}
