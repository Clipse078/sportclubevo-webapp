import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { activeMembershipOnDay } from "./membership-validation";

export type ClubLabels = {
  player: boolean;
  external: string[];
  functions: string[];
  memberships: string[];
  membershipColors?: Record<string, string>;
  membershipPeriods?: {label:string;colorHex:string|null;startsOn:string;endsOn:string|null}[];
  account: boolean;
};

const categories: Record<string,string> = {
  ACTIVE_MEMBER:"Aktivmitglied", PASSIVE_MEMBER:"Passivmitglied",
  HONORARY_MEMBER:"Ehrenmitglied", OTHER:"Sonstige Mitgliedschaft",
};

// Only project display data. Never return membership notes, user IDs or raw sport data.
export async function clubLabels(tenantId: string, day: string, id?: string) {
  const people = await prisma.person.findMany({
    where: { tenantId, ...(id ? {id} : {}) },
    select: clubLabelSelect(tenantId,day),
  });
  return mapClubLabels(tenantId,people);
}

export function clubLabelSelect(tenantId:string,day:string) {
  return {
      id:true, isPlayer:true, isFunctionary:true, isReferee:true, customFunctions:true,
      userId:true, footballJson:true,
      personMemberships: {
        where: { tenantId, ...activeMembershipOnDay(day) },
        select:{membershipType:true,notes:true,id:true,startsAt:true,endsAt:true,category:{select:{tenantId:true,name:true,colorHex:true}}},
      },
  } as const;
}
type LabelSource = Prisma.PersonGetPayload<{select:ReturnType<typeof clubLabelSelect>}>;
export function mapClubLabels(tenantId:string,people:LabelSource[]) {
  const result = new Map<string,ClubLabels>();
  for (const p of people) {
    const sport = p.footballJson;
    const teams = sport && typeof sport === "object" && !Array.isArray(sport) ? sport.externalTeams : null;
    const functions = [...p.customFunctions];
    if (p.isReferee && !functions.some(f=>f.includes("Schiedsrichter") || f==="SR-Mini")) functions.push("Schiedsrichter/in");
    if (p.isFunctionary && !functions.length) functions.push("Funktionär/in");
    const current = p.personMemberships;
    const memberships = current.map(m=>{
        if (m.category?.tenantId===tenantId) return m.category.name;
        const label = m.id.startsWith("csv-membership-") && m.notes?.match(/^CSV-Kategorie: ([^\r\n]{1,80})$/u);
        return label ? label[1] : categories[m.membershipType];
      });
    result.set(p.id, {player:p.isPlayer, account:!!p.userId, functions,
      external:Array.isArray(teams) ? teams.filter((t):t is string=>typeof t==="string" && !!t.trim()) : [],
      memberships:[...new Set(memberships)], membershipPeriods:current.map((m,i)=>({label:memberships[i],colorHex:m.category?.tenantId===tenantId?m.category.colorHex:null,startsOn:m.startsAt.toISOString().slice(0,10),endsOn:m.endsAt?.toISOString().slice(0,10)??null})), membershipColors:Object.fromEntries(current.flatMap(m=>m.category?.tenantId===tenantId ? [[m.category.name,m.category.colorHex]] : []))});
  }
  return result;
}
