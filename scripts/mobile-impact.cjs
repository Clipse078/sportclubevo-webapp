const {execFileSync}=require('node:child_process');
const areas=[
 ['membership',/auth[./]|tenant|permission|guardian|person|access|role|org-unit/i],
 ['privacy',/consent|privacy|datenschutz/i],
 ['schedule',/event|calendar|training|match|participation|team|facility|task|move-request/i],
 ['branding',/branding|design-system|logo/i],
 ['native',/^apps\/mobile\//],
 ['api',/^app\/api\/mobile\//],
 ['schema',/^prisma\//]
];
function classify(paths){
 const result=new Set();
 for(const p of paths){
  if(!/^(app\/|pages\/|src\/|apps\/mobile\/|lib\/|components\/|hooks\/|i18n\/|messages\/|types\/|prisma\/|auth\.|middleware\.|proxy\.|packages\/|package\.json|scripts\/mobile-)/.test(p))continue;
  const hits=areas.filter(([,match])=>match.test(p));
  if(!hits.length)result.add('module-review');
  for(const [area] of hits)result.add(area);
 }
 return [...result].sort()
}
function review(paths,read){
 const affected=classify(paths);
 if(!affected.length)return {affected,errors:[]};
 const files=paths.filter(p=>/^docs\/mobile\/changes\/[a-zA-Z0-9_-]+\.json$/.test(p));
 const errors=[],covered=new Set();
 for(const file of files){
  const entry=read(file);
  if(!entry)continue;
  if(!Array.isArray(entry.areas)||!['shared-data','native-change','web-only','follow-up'].includes(entry.impact)||
    !['unchanged','additive','versioned'].includes(entry.compatibility)||
    !['reason','access','verification'].every(key=>typeof entry[key]==='string'&&entry[key].trim().length>=12)){
    errors.push('Incomplete mobile assessment: '+file);continue
  }
  if(entry.impact==='follow-up'&&!entry.backlog)errors.push('Follow-up needs a backlog reference');
  if(entry.impact==='native-change'&&!paths.some(p=>/^apps\/mobile\/.+\.(js|jsx|tsx|ts)$/.test(p)&&!p.includes('/tests/')))errors.push('Missing native source change');
  if(entry.compatibility==='versioned'&&!entry.migration)errors.push('Describe older app support');
  entry.areas.forEach(x=>covered.add(x))
 }
 for(const area of affected)if(!covered.has(area))errors.push('Review mobile impact for '+area);
 return {affected,errors}
}
module.exports={classify,review};
if(require.main===module){
 const git=(...args)=>execFileSync('git',args,{encoding:'utf8'});
 const base=process.argv[2]||'--staged';

 const staged=base==='--staged';
 const resolved=staged?null:git('rev-parse','--verify','--end-of-options',base+'^{commit}').trim();
 const paths=git('diff','--no-renames','--name-only','-z',staged?'--cached':resolved+'...HEAD','--').split('\0').filter(Boolean);
 const result=review(paths,file=>{
  try{return JSON.parse(git('show',(staged?':':'HEAD:')+file))}catch{return null}
 });
 console.log('Mobile impact:',result.affected.join(', ')||'none');
 if(result.errors.length){console.error(result.errors.join('\n'));process.exitCode=1}
}
