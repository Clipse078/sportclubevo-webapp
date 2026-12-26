import {test, expect} from "vitest";
import {definition,answers,assignmentTargets,templateChanges,versionSummary} from "./templates";
import {changedFields, decideRequest, type Application} from "./requests";
function form(items: Record<string,string>){
  const data=new FormData();
  for(const [k,v] of Object.entries(items))data.set(k,v);
  return data;
}
const config={title:"Test",instructions:"Ausfüllen",label0:"Termin",type0:"date",required0:"on",label1:"Art",type1:"choice",options1:"A|B",label2:"Kontrolle",type2:"check",required2:"on",label3:"Anzahl",type3:"number"};
const template={id:"one",version:1,definition:definition(form(config))};
test("version history compares adjacent definitions without exposing earlier wording",()=>{
  const revised={...template,version:2,definition:{...template.definition,title:"Test zweite Version",instructions:"Interner Hinweis"}};
  const archived={...revised,version:3,definition:{...revised.definition,archived:true}};
  expect(versionSummary(template)).toEqual(["Vorlage erstellt"]);
  expect(versionSummary(revised,template)).toEqual(["Titel","Hinweise"]);
  expect(versionSummary(archived,revised)).toEqual(["Archiviert"]);
  expect(versionSummary({...revised,version:4},archived)).toEqual(["Wiederhergestellt"]);
  expect(versionSummary(archived,template)).toEqual(["Vergleich nicht verfügbar"]);
  expect(versionSummary(revised,{...template,id:"two"})).toEqual(["Vergleich nicht verfügbar"]);
});
const valid={answer0:"2026-12-25",answer1:"A",answer2:"yes",answer3:"2"};
test("configured choices, dates, numbers and acknowledgements are validated server side",()=>{
  expect(answers(template,form(valid)).answers).toEqual(Object.values(valid));
  for(const diff of [{answer0:"2026-02-31"},{answer1:"C"},{answer2:""},{answer3:"NaN"}])
    expect(()=>answers(template,form({...valid,...diff}))).toThrow();
  expect(()=>definition(form({...config,label1:"Termin"}))).toThrow();
  expect(()=>definition(form({...config,type0:"script"}))).toThrow();
  expect(()=>definition(form({...config,options1:"A|A"}))).toThrow();
});
test("submission requires acknowledgement and answers for the assigned version",()=>{
  const sheet=answers(template,form(valid));
  const draft:Application={title:"Test",category:"Demo",note:"",reason:"",owner:"a",reviewer:"b",state:"draft",sheet};
  const submit=(record:Application)=>decideRequest(record,"a","submitted","","2026-12-25");
  expect(()=>submit(draft)).toThrow();
  expect(()=>submit({...draft,sheet:{...sheet,acknowledged:true,answers:[]}})).toThrow();
  const submitted=submit({...draft,sheet:{...sheet,acknowledged:true}}).request;
  expect(submitted.sheet?.template.version).toBe(1);
  expect(submitted.state).toBe("submitted");
});

test("partial drafts do not count as complete even with an acknowledgement",()=>{
  const sheet=answers(template,form({answer1:"B"}),true);
  expect(sheet.answers).toEqual(["","B","",""]);
  const draft:Application={title:"Test",category:"",note:"",reason:"",owner:"a",reviewer:"b",state:"draft",
    sheet:{...sheet,acknowledged:true}};
  expect(()=>decideRequest(draft,"a","submitted","","2026-12-25")).toThrow();
  expect(()=>decideRequest({...draft,state:"submitted"},"b","approved","Grund","2026-12-25")).toThrow();
  expect(()=>answers(template,form({answer0:"2026-12-32"}),true)).toThrow();
  const repeated=form(valid);
  repeated.append("answer1","B");
  expect(()=>answers(template,repeated,true)).toThrow();
});
test("assigned reviewer cannot be replaced on submission or approval",()=>{
  const req:Application={title:"Test",category:"",note:"A",reason:"",owner:"a",reviewer:"c",assignedReviewer:"b",state:"draft"};
  expect(()=>decideRequest(req,"a","submitted","","2026-12-25")).toThrow();
  expect(()=>decideRequest({...req,state:"submitted"},"c","approved","Grund","2026-12-25")).toThrow();
});

test("template assignment targets are bounded, intentional and never mix own drafts into a batch",()=>{
  const parse=(ids:string[],batch=true)=>{
    const data=new FormData();
    if(batch)data.set("batch","yes");
    for(const id of ids)data.append("owner",id);
    return assignmentTargets(data,"me");
  };
  expect(parse(["me"],false)).toEqual(["me"]);
  expect(parse(["one","two"])).toEqual(["one","two"]);
  expect(parse(["one","two"],false)).toBeNull();
  for(const ids of [[],["me","one"],["one","one"],[""],[" one"],["a\0b"]]){
    expect(parse(ids)).toBeNull();
  }
  const full=Array.from({length:25},(_,i)=>"person"+i);
  expect(parse(full)).toEqual(full);
  expect(parse([...full,"extra"])).toBeNull();
  const ambiguous=form({owner:"one",batch:"yes"});
  ambiguous.append("batch","yes");
  expect(assignmentTargets(ambiguous,"me")).toBeNull();
});

test("template versions reject incomplete, ambiguous or truncated field definitions",()=>{
  const invalid:Record<string,string>[]= [
    {label0:" "},{label4:"",type4:"date"},{label5:"Lücke",type5:"date"},
    {type20:"text",label20:"Überlauf"},{type01:"text"},{required0:"false"},
    {options1:"A| |B"},{options1:"A | A"},{options0:"wrong"}
  ];
  for(const patch of invalid)expect(()=>definition(form({...config,...patch}))).toThrow();
  const duplicates=form(config);
  duplicates.append("required2","on");
  expect(()=>definition(duplicates)).toThrow();
  const full=form({title:" Test ",instructions:" Info "});
  for(let i=0;i<20;i++){
    full.set("type"+i,"choice");
    full.set("label"+i,"Frage "+i);
    full.set("options"+i," Ja | Nein ");
  }
  const result=definition(full);
  expect(result.fields).toHaveLength(20);
  expect(result.fields[19]?.options).toEqual(["Ja","Nein"]);
  expect(result.title).toBe("Test");
});

import {changeDraftArchive,visibleTo} from "./requests";
test("only the draft owner can archive or restore, with no approval, issue or access change",()=>{
  const draft:Application={title:"Test",category:"Test",owner:"a",reviewer:"b",assignedReviewer:"b",
    reason:"",note:"Privat",sheet:{...answers(template,form(valid)),acknowledged:true},state:"draft"};
  const archived=changeDraftArchive(draft,"a",true);
  expect(archived.archived).toBe(true);
  expect(visibleTo(archived,"b")).toBe(false);
  expect(visibleTo(archived,"a")).toBe(true);
  expect(()=>decideRequest(archived,"a","submitted","","2026-12-26")).toThrow();
  expect(()=>changeDraftArchive(archived,"a",true)).toThrow();
  for(const user of ["","b","c"]){
    expect(()=>changeDraftArchive(draft,user,true)).toThrow();
    expect(()=>changeDraftArchive(archived,user,false)).toThrow();
  }
  expect(changeDraftArchive(archived,"a",false)).toEqual(draft);
  for(const state of ["submitted","returned","approved","rejected","withdrawn"] as const)
    expect(()=>changeDraftArchive({...draft,state},"a",true)).toThrow();
});

test("resubmission comparison shows changed fields only to the same reviewer",()=>{
  const sheet={...answers(template,form(valid)),acknowledged:true};
  const a:Application={state:"submitted",owner:"o",reviewer:"r",reason:"",title:"A",category:"B",note:"alt",sheet,
    material:{article:"k",title:"Shirt",team:"x",teamName:"Test",quantity:1,due:"2026-12-26"}};
  const b:Application={...a,note:"neu",material:{...a.material!,quantity:3},
    sheet:{...sheet,answers:["2026-12-27","B","yes","2"]}};
  expect(changedFields(a,b,"r")).toEqual(["Ergänzung","Menge","Feld · Termin","Feld · Art"]);
  expect(changedFields(a,a,"r")).toEqual([]);
  expect(changedFields(a,{...a,material:undefined},"r")).toEqual(["Material entfernt"]);
  expect(changedFields(a,b,"o")).toBeNull();
  expect(changedFields({...a,reviewer:"elsewhere"},b,"r")).toBeNull();
  expect(changedFields({...a,state:"draft"},b,"r")).toBeNull();
  expect(changedFields({...a,owner:"other"},b,"r")).toBeNull();
  expect(changedFields({...a,sheet:undefined},b,"r")).toBeNull();
});

test("preview and save compare validated field positions, including required flags and ordered choices",()=>{
  const prior=template.definition;
  const next=definition(form({...config,title:" Test ",options1:" A | B "}));
  expect(templateChanges(prior,next)).toEqual([]);
  const changed=definition(form({...config,instructions:"Neue Hinweise",required1:"on",
    options1:"B|A",type3:"text",label4:"Frage",type4:"check"}));
  expect(templateChanges(prior,changed)).toEqual(["Hinweise","Feld 2 · neu erforderlich, Auswahl",
    "Feld 4 · Typ","Feld 5 hinzugefügt"]);
  expect(templateChanges(changed,prior)).toContain("Feld 5 entfernt");
  const swapped={...prior,fields:[prior.fields[1],prior.fields[0],...prior.fields.slice(2)]};
  expect(templateChanges(prior,swapped)).toHaveLength(2);
  expect(templateChanges(prior,definition(form({...config,label0:"Privater Text"})))).toEqual(["Feld 1 · Bezeichnung"]);
});
