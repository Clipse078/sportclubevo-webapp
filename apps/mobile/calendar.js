function calendar(zone){
 let timeZone=zone||'UTC';
 try{new Intl.DateTimeFormat('de-CH',{timeZone})}catch{timeZone='UTC'}
 const fmt=options=>new Intl.DateTimeFormat('de-CH',{timeZone,...options});
 const day=fmt({day:'numeric'}),month=fmt({month:'short'}),short=fmt({weekday:'short',day:'numeric',month:'short'}),full=fmt({weekday:'long',day:'numeric',month:'long'}),time=fmt({hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const value=(f,t)=>Number.isFinite(new Date(t).getTime())?f.format(new Date(t)):'–';
 const when=t=>value(short,t)+' · '+value(time,t);
 function date(e){
  if(e.allDay)return value(short,e.startAt)+' · Ganztägig';
  let label=when(e.startAt);
  if(e.endAt&&Date.parse(e.endAt)>Date.parse(e.startAt)){
   label+=' – '+(value(short,e.startAt)===value(short,e.endAt)?value(time,e.endAt):when(e.endAt));
  }
  return label;
 }
 return {timeZone,day:t=>value(day,t),month:t=>value(month,t),today:()=>value(full,Date.now()),when,date}
}
const kind=item=>({reply:'Teilnahme',coach:'Trainerteam',task:'Aufgaben',move:'Spielbetrieb'})[item.id.split(':')[0]];
function group(item){
 if(kind(item)==='Teilnahme')return 'person:'+item.id.split(':').at(-1);
 return kind(item);
}
function choices(items){
 const counts=new Map(),options=new Map();
 for(const x of items){
  const key=group(x);
  if(!key||options.has(key))continue;
  const title=key.startsWith('person:')?x.label.split(' · ')[0]:key;
  options.set(key,{key,title,label:x.label});
  counts.set(title,(counts.get(title)||0)+1);
 }
 const duplicate=new Map();
 return [...options.values()].map(o=>{
  if(counts.get(o.title)===1)return o;
  const index=(duplicate.get(o.label)||0)+1;
  duplicate.set(o.label,index);
  return {...o,title:o.label+(index>1?' ('+index+')':'')};
 });
}
function visible(items,filter,query){
 const term=query.trim().toLocaleLowerCase('de-CH');
 return items.filter(x=>(!filter||kind(x)===filter||group(x)===filter)&&[x.title,x.label,x.location].join(' ').toLocaleLowerCase('de-CH').includes(term))
}
module.exports={calendar,kind,visible,choices};
