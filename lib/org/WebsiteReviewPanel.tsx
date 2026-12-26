import { orgSeasons } from "./season-source";
import { seasonFor } from "./season-summary";
import { SeasonAssignments } from "./SeasonAssignments";
import { redirect,notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { reviewContext,source,suggestSeason,reviewAccess } from "./website-review";
import { projectStructure,validSelection,sameSelection,sameStructure,publicLabel,reviewedStructure,type Selection } from "./website-projection";
import { WebsitePreview } from "./WebsitePreview";

const path="/dashboard/org-units";
const url=(season:string)=>path+"?view=website&season="+encodeURIComponent(season);
async function write(tenant:string,actor:string,season:string,revision:number,intent:boolean|"withdraw",data:FormData) {
  "use server";
  const ctx=await reviewContext();
  if(ctx.tenant!==tenant||ctx.actor!==actor||typeof season!=="string"||(typeof intent!=="boolean"&&intent!=="withdraw"))notFound();
  const approve=intent===true;
  const withdraw=intent==="withdraw";
  const {units,teams,last,version,fresh}=await source(tenant,season);
  if(!teams.length)notFound();
  const fail=():never=>redirect(url(season)+"&stale=1");
  if((last?.revision??0)!==revision)return fail();
  if(approve&&(!last||!fresh||data.getAll("checkedLabels").length!==1||data.get("checkedLabels")!=="yes"))return fail();
  if(withdraw && (!last?.approved || !fresh || data.getAll("withdraw").length!==1 ||
    data.get("withdraw")!=="yes" || data.has("units") || data.has("teams")))return fail();
  const selection:Selection=approve||withdraw?last!.selection:{
    units:Array.from(new Set(data.getAll("units").map(String))),
    teams:Array.from(new Set(data.getAll("teams").map(String)))
  };
  if(!selection||!validSelection(selection,units,teams))return fail();
  const plan=projectStructure(units,teams,selection);
  if(plan.blocked.length)return fail();
  if(approve&&(!last||last.approved||last.actor===actor||!plan.roots.length||!sameStructure(plan.roots,last.snapshot)))return fail();
  if(withdraw && (!last || !sameStructure(plan.roots,last.snapshot)))return fail();
  if(!approve && !withdraw && (last ? fresh&&sameSelection(selection,last.selection)&&sameStructure(plan.roots,last.snapshot) : !plan.roots.length))return fail();
  const sourceVersion=version(selection);
  if(!sourceVersion)return fail();
  const saved=await prisma.$executeRaw`INSERT INTO "OrgWebsiteReview"(tenant,season,revision,actor,selection,snapshot,approved)
    VALUES(${tenant},${season},${revision+1},${actor},${JSON.stringify({units:selection.units,teams:selection.teams,sourceVersion,...(withdraw?{withdrawn:true}:{})})}::jsonb,${JSON.stringify(plan.roots)}::jsonb,${approve})
    ON CONFLICT DO NOTHING`;
  if(!saved)return fail();
  revalidatePath(path);
  redirect(url(season));
}

export async function WebsiteReviewPanel({season,stale}:{season:string;stale:boolean}){
  const {tenant,actor}=await reviewContext();
  const seasons=await orgSeasons(tenant);
  const selected=seasonFor(seasons,season);
  if(!selected)return <div>Keine Teams mit aktiver Saison. <a href={path}>Zur Struktur</a></div>;
  const [{units,teams,last,fresh},history,canAssign]=await Promise.all([
    source(tenant,selected.id),
    prisma.$queryRaw<{revision:number;changed:Date;approved:boolean;withdrawn:boolean;actor:string}[]>`
      SELECT revision,actor,changed,approved FROM "OrgWebsiteReview"
      WHERE tenant=${tenant} AND season=${selected.id} ORDER BY revision DESC LIMIT 20`,
    reviewAccess(tenant,true)
  ]);
  const prior=!last?seasons.filter(s=>s.startDate<selected.startDate)
    .sort((a,b)=>b.startDate.getTime()-a.startDate.getTime())[0]:undefined;
  const initial=last?.selection??{units:[],teams:[]};
  const preview=projectStructure(units,teams,initial);
  const valid=last && fresh && (last.approved ? Boolean(reviewedStructure(units,teams,last)) :
    validSelection(initial,units,teams)&&!preview.blocked.length&&sameStructure(preview.roots,last.snapshot));
  const revision=last?.revision??0;
  const safeUnits=new Set(units.filter(u=>publicLabel(u.name)).map(u=>u.id));
  const safeTeams=new Set(teams.filter(t=>t.websiteVisible&&publicLabel(t.displayName)).map(t=>t.id));
  const visible={units:initial.units.filter(id=>safeUnits.has(id)),
    teams:initial.teams.filter(id=>safeTeams.has(id)&&preview.assignments.has(id))};
  return <section className="mx-auto max-w-[1200px] space-y-4 text-sm">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <a href={path+"?season="+encodeURIComponent(selected.id)} className="fca-button-secondary min-h-11">Zur Vereinsstruktur</a>
      <div className="flex flex-wrap gap-2">{seasons.map(s=><a key={s.id} href={url(s.id)} aria-current={selected.id===s.id?"page":undefined}
        className="rounded-xl border px-4 py-3 aria-[current=page]:bg-[var(--surface-3)]">{s.name}</a>)}</div>
    </div>
    <div className="sce-premium-surface flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4">
      <div><strong>{!last?"Noch kein Entwurf":!valid?"Struktur geändert · erneut prüfen":last.approved?"Intern freigegeben":last.selection.withdrawn?"Freigabe zurückgezogen":"Entwurf"}{last&&" · Version "+revision}</strong>
        <p>Interne Prüfung durch eine zweite Person. Es wird nichts veröffentlicht.</p></div>
    </div>
    {stale&&<p role="alert">Änderung nicht gespeichert. Bitte aktuellen Stand und Berechtigung prüfen.</p>}
    {canAssign&&<SeasonAssignments actor={actor} tenant={tenant} season={selected.id} teams={teams} units={units}/>}
    <WebsitePreview key={[tenant,actor,selected.id,revision,stale].join(":")} teams={teams} units={units} initial={visible} needsReview={Boolean(last&&!valid)}
      priorName={prior?.name} suggest={prior?suggestSeason.bind(null,tenant,actor,prior.id,selected.id):undefined}
      save={write.bind(null,tenant,actor,selected.id,revision,false)}
      withdraw={valid&&last?.approved?write.bind(null,tenant,actor,selected.id,revision,"withdraw"):undefined}
      approve={valid&&last&&last.actor!==actor&&!last.approved&&preview.roots.length>0
        ? write.bind(null,tenant,actor,selected.id,revision,true) : undefined}/>
    {history.length>0&&<details><summary className="cursor-pointer py-3">Verlauf · letzte {history.length} Änderungen</summary>
      {history.map(h=><p key={h.revision}>Version {h.revision} · {h.approved?"Freigabe":h.withdrawn?"Freigabe zurückgezogen":"Entwurf"} · {h.actor===actor?"Ich":"Vereinsverwaltung"} · {h.changed.toLocaleString("de-CH",{timeZone:"UTC"})} UTC</p>)}
    </details>}
  </section>;
}
