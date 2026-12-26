"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { caseContext, current, assertCurrentReviewers } from "./store";
import { Invalid, categoriesFromText, revise, canManage, type Report } from "./workflow";

const path = "/dashboard/vorfaelle-disziplin";

export async function saveCase(tenant: string, actor: string, id: string, revision: number, _error: string, data: FormData): Promise<string> {
  const ctx = await caseContext();
  if (tenant !== ctx.tenant || actor !== ctx.actor) return "Konto gewechselt. Bitte neu laden.";
  if (typeof id !== "string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id) || !Number.isSafeInteger(revision) || revision < 0) return "Ungültige Anfrage.";
  const old = revision ? await current(ctx, id) : null;
  const conflict = "Der Fall wurde inzwischen geändert. Bitte neu laden und prüfen.";
  if ((old?.revision ?? 0) !== revision) return conflict;
  let change;
  try {
    change = revise(old?.body ?? null, data, ctx.actor, ctx.eligible, ctx.today);
  } catch (error) {
    return error instanceof Invalid ? error.message : "Eingaben prüfen.";
  }
  const name = (id: string) => ctx.reviewers.find(r => r.id === id)?.name ?? "Frühere Zuständigkeit";
  const action=data.get("action");
  const recheck=action==="assign"?[...change.body.readers]:[];
  if(action==="revoke" || action==="restrict"){
    const removed=old?.body.readers.filter(id=>!change.body.readers.includes(id))??[];
    change.detail+=" · Ohne Zugriff · "+removed.map(name).join(", ");
    if(old?.body.owner!==change.body.owner)change.detail+=" · Leitung · "+name(change.body.owner);
  }
  if(action==="add" || action==="delegate"){
    const tasks=change.body.measures;
    const task=tasks[action==="add"?tasks.length-1:Number(data.get("index"))];
    if(task.responsible)recheck.push(task.responsible);
    change.detail+=" · Zuständig · "+(task.responsible?name(task.responsible):"Fallleitung");
  }
  if (action === "assign") {
    change.detail = "Leitung · " + name(change.body.owner) + " · Zugriff · " + change.body.readers.map(name).join(", ");
    const reverted=old?.body.measures.filter(m=>!m.done&&m.responsible&&!change.body.readers.includes(m.responsible));
    if(reverted?.length)change.detail+=" · Übernahme durch Fallleitung · "+reverted.map(m=>m.title).join(", ");
  }
  // Removing a reader must remain possible when their account is inactive.
  await assertCurrentReviewers(ctx,recheck);
  const key = id;
  const inserted = await prisma.$executeRaw`
    INSERT INTO "DisciplineRevision"(tenant,id,revision,body,actor,action,detail)
    VALUES (${ctx.tenant},${key}::uuid,${revision + 1},${JSON.stringify(change.body)}::jsonb,
      ${ctx.actor},${change.label},${change.detail})
    ON CONFLICT (tenant,id,revision) DO NOTHING`;
  if (!inserted) return conflict;
  revalidatePath(path);
  redirect(path + "?fall=" + key + "#akte");
}

export async function saveCategories(tenant:string,actor:string,version:number,data:FormData):Promise<string>{
  const ctx=await caseContext();
  if(actor!==ctx.actor || tenant!==ctx.tenant || !Number.isSafeInteger(version) || version<0 || version>2147483646)
    return "Kontext hat sich geändert. Bitte neu laden.";
  let categories;
  try{categories=categoriesFromText(data.get("categories"))}
  catch(error){return error instanceof Invalid?error.message:"Kategorien prüfen."}
  await assertCurrentReviewers(ctx);
  const saved=await prisma.$executeRaw`
    INSERT INTO "DisciplineCategories"(tenant,version,categories,actor)
    SELECT ${tenant},${version+1},ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(categories)}::jsonb)),${actor}
    WHERE (SELECT coalesce(max(version),0) FROM "DisciplineCategories" WHERE tenant=${tenant})=${version}
    ON CONFLICT (tenant,version) DO NOTHING`;
  if(!saved)return "Kategorien wurden zwischenzeitlich geändert. Bitte neu laden.";
  revalidatePath(path);
  redirect(path);
}

// Details from an earlier report are more sensitive than the audit label.
// Current leadership and membership on both sides of the edit are required.
export async function compareCorrection(tenant:string, actor:string, id:string, version:number, revision:number) {
  const ctx=await caseContext();
  if(tenant!==ctx.tenant || actor!==ctx.actor || typeof id!=="string" ||
    !Number.isSafeInteger(version) || !Number.isSafeInteger(revision) ||
    revision<2 || revision>version || version>2147483647)return null;
  const live=await current(ctx,id);
  if(version!==live.revision || !canManage(live.body,actor))return null;
  type Fields=Pick<Report,"title"|"category"|"occurred"|"facts"|"due">;
  const pair=await prisma.$queryRaw<Fields[]>`
    SELECT body->>'title' AS title, body->>'category' AS category,
      body->>'occurred' AS occurred, body->>'facts' AS facts, body->>'due' AS due
    FROM "DisciplineRevision"
    WHERE tenant=${tenant} AND id=${id}::uuid AND revision IN (${revision-1},${revision})
      AND (revision=${revision-1} OR action='Falldaten bearbeitet')
      AND (body->'readers') @> jsonb_build_array(${actor}::text)
    ORDER BY revision`;
  if(pair.length!==2)return null;
  const fresh=await caseContext();
  if(fresh.tenant!==tenant || fresh.actor!==actor)return null;
  const latest=await current(fresh,id);
  if(latest.revision!==version || !canManage(latest.body,actor))return null;
  await assertCurrentReviewers(fresh);
  const fields:[keyof Fields,string][]=[
    ["title","Kurztitel"],["category","Kategorie"],["occurred","Vorfallsdatum"],
    ["facts","Sachverhalt"],["due","Wiedervorlage"]
  ];
  return fields.flatMap(([key,label])=>{
    const format=(value:string)=>key==="occurred" || key==="due"
      ? value.split("-").reverse().join(".") || "Keine" : value;
    return pair[0][key]===pair[1][key]?[]:[
      {label,before:format(pair[0][key]),after:format(pair[1][key])}
    ];
  });
}
