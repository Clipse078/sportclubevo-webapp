// Run with node tests/privacy-integration.cjs <local webapp checkout>
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]),ts=require(path.join(process.argv[3]||root,'node_modules/typescript'));
let actor={id:'user',activeTenantId:'club',activeMembershipId:'member'},valid=true,templates=[],authorities=[];
const tx={
 tenantMembership:{findFirst:async({where})=>valid&&where.isActive&&where.tenantId==='club'&&where.userId==='user'&&where.id==='member'?{id:'member'}:null},
 personConsentTemplateVersion:{findMany:async({where})=>templates.filter(x=>x.tenantId===where.tenantId&&x.status===where.status)},
 personConsentAuthorityPolicyVersion:{findMany:async({where})=>authorities.filter(x=>x.tenantId===where.tenantId&&x.status===where.status)}
};
function load(file){
 const out={};
 const js=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function('require','exports',js)(name=>{
  if(name==='@/auth')return {auth:async()=>({user:actor})};
  if(name==='@/lib/db/prisma')return {prisma:{$transaction:fn=>fn(tx)}};
  if(name.startsWith('@/'))return load(path.join(root,name.slice(2)+'.ts'));
  if(name.startsWith('.'))return load(path.resolve(path.dirname(file),name+'.ts'));
  return require(name)
 },out);
 return out
}
const {GET}=load(path.join(root,'app/api/mobile/privacy/route.ts'));
const consent=n=>load(path.join(root,'lib/consent',n+'.ts'));
const {createClubImageTemplate}=consent('club-image-template'),{authorityPolicyHash}=consent('authority-policy');
const base={tenantId:'club',id:'v1',locale:'de-CH',status:'APPROVED',approvedAt:new Date(),approvedByPersonId:'private'};
const m=createClubImageTemplate({tenantId:'club',versionId:'v1'},{clubName:'Testverein',controller:'Verein',privacyNotice:'Testtext',withdrawalInstructions:'Kontakt',officialChannels:'Web'});
const w={privacyNotice:'Hinweise',locale:'de-CH',title:'Titel',emailNotice:'Mail',selfDeclaration:'Selbst',guardianDeclaration:'Eltern',intentDeclaration:'Ziel',reviewNotice:'Prüfung',allowSelfDeclarations:true,allowGuardianDeclarations:true};
const media={...base,wordingJson:m.wording,wordingHash:m.wordingHash},policy={...base,wordingJson:w,wordingHash:authorityPolicyHash(w)};
async function read(){const r=await GET();assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);return (await r.json()).notice}
(async()=>{
 templates=[media];authorities=[policy];
 const club={id:'club',key:'fixture',name:'Testverein'};
 const mobile=require('../client').client(async url=>{
  if(url.endsWith('/api/auth/session'))return {ok:true,url,json:async()=>({user:{...actor,availableTenants:[club]}})};
  assert.ok(url.endsWith('/api/mobile/privacy'));
  return GET();
 });
 const rendered=await mobile.privacy({id:'user',membership:'member',club});
 assert.equal(rendered.privacyNotice,'Testtext');
 const n=await read();assert.equal(n.privacyNotice,'Testtext');assert.equal(n.authorityNotice,'Hinweise');assert.ok(!JSON.stringify(n).includes('private'));
 for(const rows of [[],[media,media],[{...media,status:'DRAFT'}],[{...media,tenantId:'other'}],[{...media,approvedAt:null}],[{...media,wordingHash:'0'.repeat(64)}]]){
  templates=rows;assert.equal(await read(),null)
 }
 templates=[media];authorities=[policy,policy];assert.equal(await read(),null);
 authorities=[{...policy,wordingJson:{...w,privacyNotice:'changed'}}];assert.equal(await read(),null);
 valid=false;assert.equal((await GET()).status,403);
 actor=null;assert.equal((await GET()).status,401);
 console.log('Privacy integration checks passed')
})().catch(e=>{console.error(e);process.exitCode=1})
