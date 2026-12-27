import { prisma } from "@/lib/db/prisma";

export type ClubLabels = {
  player: boolean;
  external: string[];
  functions: string[];
  memberships: string[];
  membershipColors?: Record<string, string>;
  account: boolean;
};

const categories: Record<string,string> = {
  ACTIVE_MEMBER:"Aktivmitglied", PASSIVE_MEMBER:"Passivmitglied",
  HONORARY_MEMBER:"Ehrenmitglied", OTHER:"Sonstige Mitgliedschaft",
};

// Only project display data. Never return membership notes, user IDs or raw sport data.
export async function clubLabels(tenantId: string, day: string, id?: string) {
  const startOfDay = new Date(day + "T00:00:00.000Z");
  const startOfNextDay = new Date(startOfDay);
  startOfNextDay.setUTCDate(startOfNextDay.getUTCDate() + 1);
  const people = await prisma.person.findMany({
    where: { tenantId, ...(id ? {id} : {}) },
    select: {
      id:true, isPlayer:true, isFunctionary:true, isReferee:true, customFunctions:true,
      userId:true, footballJson:true,
      personMemberships: {
        where: {
          tenantId,
          status: "ACTIVE",
          startsAt: { lt: startOfNextDay },
          OR: [{ endsAt: null }, { endsAt: { gte: startOfDay } }],
        },
        select:{membershipType:true,notes:true,id:true,category:{select:{name:true,colorHex:true}}},
      },
    },
  });
  const result = new Map<string,ClubLabels>();
  for (const p of people) {
    const sport = p.footballJson;
    const teams = sport && typeof sport === "object" && !Array.isArray(sport) ? sport.externalTeams : null;
    const functions = [...p.customFunctions];
    if (p.isReferee && !functions.some(f=>f.includes("Schiedsrichter") || f==="SR-Mini")) functions.push("Schiedsrichter/in");
    if (p.isFunctionary && !functions.length) functions.push("Funktionär/in");
    const current = p.personMemberships;
    const memberships = current.map(m=>{
        if (m.category) return m.category.name;
        const label = m.id.startsWith("csv-membership-") && m.notes?.match(/^CSV-Kategorie: ([^\r\n]{1,80})$/u);
        return label ? label[1] : categories[m.membershipType];
      });
    result.set(p.id, {player:p.isPlayer, account:!!p.userId, functions,
      external:Array.isArray(teams) ? teams.filter((t):t is string=>typeof t==="string" && !!t.trim()) : [],
      memberships:[...new Set(memberships)], membershipColors:Object.fromEntries(current.flatMap(m=>m.category ? [[m.category.name,m.category.colorHex]] : []))});
  }
  return result;
}
