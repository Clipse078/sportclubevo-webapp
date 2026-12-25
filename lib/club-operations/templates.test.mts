import {test, expect} from "vitest";
import {definition,answers} from "./templates";
import {decideRequest, type Application} from "./requests";
function form(items: Record<string,string>){
  const data=new FormData();
  for(const [k,v] of Object.entries(items))data.set(k,v);
  return data;
}
const config={title:"Test",instructions:"Ausfüllen",label0:"Termin",type0:"date",required0:"on",label1:"Art",type1:"choice",options1:"A|B",label2:"Kontrolle",type2:"check",required2:"on",label3:"Anzahl",type3:"number"};
const template={id:"one",version:1,definition:definition(form(config))};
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
