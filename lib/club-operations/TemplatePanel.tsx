import { OperationForm } from "./OperationForm";
import { requestNotices, operationFailure } from "./operation-feedback";
import { randomUUID } from "node:crypto";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { operator, activeAdmin } from "./access";
import { TemplateEditor } from "./TemplateEditor";
import {TemplateTargets} from "./TemplateTargets";
import { assignmentTargets, definition, templateChanges, type Template } from "./templates";

const path="/dashboard/formulare-freigaben";
const valid=(key:string)=>/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(key);
async function update(tenant:string,actor:string,id:string,version:number,archive:boolean,data:FormData) {
  "use server";
  const {t,user}=await operator();
  if(t!==tenant||user!==actor||typeof id!=="string"||!valid(id)||!Number.isSafeInteger(version)||version<0)notFound();
  const [prior]=await prisma.$queryRaw<Template[]>`SELECT id,version,definition FROM "OperationTemplate"
    WHERE tenant=${t} AND id=${id}::uuid ORDER BY version DESC LIMIT 1`;
  if((prior?.version??0)!==version || (archive && !prior) || (!archive && prior?.definition.archived))return operationFailure(data,requestNotices,"stale",path+"?notice=stale");
  let def;
  try{def=archive?{...prior.definition,archived:!prior.definition.archived}:definition(data)}
  catch{return operationFailure(data,requestNotices,"template",path+"?notice=template")}
  if(!archive&&prior&&!templateChanges(prior.definition,def).length)
    return operationFailure(data,requestNotices,"unchanged",path+"?templates=1&notice=unchanged#desk");
  const ok=await prisma.$executeRaw`INSERT INTO "OperationTemplate"(tenant,id,version,actor,definition)
    VALUES(${t},${id}::uuid,${version+1},${user},${JSON.stringify(def)}::jsonb) ON CONFLICT DO NOTHING`;
  if(!ok)return operationFailure(data,requestNotices,"stale",path+"?notice=stale");
  revalidatePath(path);redirect(path+"?templates=1#templates");
}

class AssignmentCollision extends Error {}
async function assign(tenant:string,actor:string,id:string,version:number,requestId:string,data:FormData) {
  "use server";
  const {t,user}=await operator();
  if(t!==tenant||user!==actor||!valid(id)||!valid(requestId)||!Number.isSafeInteger(version))notFound();
  const owners=assignmentTargets(data,user);
  if(!owners)return operationFailure(data,requestNotices,"invalid",path+"?notice=invalid");
  const eligible=await prisma.user.findMany({
    where:{...activeAdmin(t),id:{in:owners}},select:{id:true}
  });
  const grants=new Set(eligible.map(person=>person.id));
  if(owners.some(owner=>!grants.has(owner)))notFound();

  // The bound first request ID is the replay guard for the entire operation.
  // Conflicting submissions must roll back all other drafts too.
  const targets=owners.map((owner,index)=>({owner,id:index===0?requestId:randomUUID(),reviewer:owner===user?"":user}));
  try{
    await prisma.$transaction(async tx=>{
      const written=await tx.$executeRaw`
        INSERT INTO "ClubOperation"(tenant,id,kind,revision,actor,action,body)
        SELECT ${t},target->>'id','request',1,${user},'Vorlage zugewiesen',
          jsonb_build_object('title',definition->>'title','category','Formular','owner',target->>'owner',
            'assignedReviewer',target->>'reviewer','reviewer',target->>'reviewer','state','draft','reason','','note','',
            'sheet',jsonb_build_object('template',jsonb_build_object('id',id,'version',version,'definition',definition),'answers','[]'::jsonb))
        FROM (SELECT * FROM "OperationTemplate" WHERE tenant=${t} AND id=${id}::uuid ORDER BY version DESC LIMIT 1) latest
        CROSS JOIN jsonb_array_elements(${JSON.stringify(targets)}::jsonb) AS choices(target)
        WHERE version=${version} AND definition->>'archived'='false'
        ON CONFLICT DO NOTHING`;
      if(written!==targets.length)throw new AssignmentCollision();
    });
  }catch(error){
    if(error instanceof AssignmentCollision)return operationFailure(data,requestNotices,"stale",path+"?notice=stale");
    throw error;
  }
  revalidatePath(path);
  redirect(owners[0]===user?path+"?item="+requestId:owners.length===1?path+"?notice=assigned":path+"?notice=batch&templates=1#desk");
}

export async function TemplatePanel({t,user,people,expanded}:{t:string;user:string;people:{id:string;firstName:string;lastName:string}[];expanded:boolean}){
  const templates=await prisma.$queryRaw<Template[]>`
    SELECT * FROM (SELECT DISTINCT ON (id) id,version,definition FROM "OperationTemplate"
      WHERE tenant=${t} ORDER BY id,version DESC) current_version ORDER BY definition->>'title'`;
  return <details key={JSON.stringify([t,user])} id="templates" open={expanded} className="min-w-0 grow scroll-mt-24 rounded-xl border border-[var(--border)] open:basis-full open:px-4 open:pb-4 sm:grow-0">
    <summary className="min-h-11 cursor-pointer px-2 py-3 font-semibold sm:px-3"><span className="hidden sm:inline">Formularvorlagen</span><span className="sm:hidden">Vorlagen</span> · {templates.length}</summary>
    <p className="my-3">Für interne Anträge. Bestehende Zuweisungen behalten ihre Version. Keine rechtsgültige E-Signatur.</p>
    <details><summary className="cursor-pointer py-3 font-semibold">+ Vorlage erstellen</summary>
      <TemplateEditor save={update.bind(null,t,user,randomUUID(),0,false)}/></details>
    {templates.map(({id,version,definition:d})=><details key={id+version} className="border-t py-3">
      <summary className="cursor-pointer py-2">{d.title} · Version {version}{d.archived?" · Archiv":""}</summary>
      <p className="my-3 whitespace-pre-wrap">{d.instructions}</p>
      {!d.archived&&<>
        <OperationForm action={assign.bind(null,t,user,id,version,randomUUID())} className="my-3 max-w-xl">
          <TemplateTargets user={user} people={people}/>
        </OperationForm>
        <details><summary className="cursor-pointer py-3 font-semibold">Vorschau und Bearbeitung</summary>
          <TemplateEditor initial={d} save={update.bind(null,t,user,id,version,false)}/></details>
      </>}
      <OperationForm action={update.bind(null,t,user,id,version,true)}><button className="fca-button-secondary min-h-11">{d.archived?"Wiederherstellen":"Archivieren"}</button></OperationForm>
    </details>)}
  </details>;
}
