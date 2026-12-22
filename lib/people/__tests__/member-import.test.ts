import {it,expect,vi} from "vitest";
import {readCsv,planMembers,fields} from "../member-import";
import {runMemberImport} from "../member-import-service";
const db=vi.hoisted(()=>({
  teamSeason:{findMany:vi.fn()},person:{findMany:vi.fn(),createMany:vi.fn()},
  personExternalIdentity:{createMany:vi.fn()},personImportContactSnapshot:{createMany:vi.fn()},
  personMembership:{findMany:vi.fn(),createMany:vi.fn()},playerSquadMember:{createMany:vi.fn()},auditLog:{create:vi.fn()}
}));
const permission=vi.hoisted(()=>vi.fn());
vi.mock("@/lib/permissions/resolve-request-any-permission",()=>({resolveRequestAnyPermission:permission}));
vi.mock("@/lib/tenants/active-tenant",()=>({getActiveTenant:async()=>({id:"a",timezone:"Europe/Zurich"})}));
vi.mock("@/lib/db/prisma",()=>({prisma:{$transaction:(cb:(tx:typeof db)=>unknown)=>cb(db)}}));
const teams=Array.from({length:40},(_,i)=>({id:"s"+i,displayName:"Team "+i,name:"Club "+i,startDate:new Date("2025-07-01"),ageGroup:"AKTIVE"}));
const rows=Array.from({length:1000},(_,i)=>fields.map((_,j)=>["Anna","Test"+i,"00"+i,"01.08.2024","2000-03-01",i+"@example.org","","","","0412","","CH","Team "+i%40+(i%5===0?"|Team "+(i+1)%40:"")][j]??""));
it("recognises Swiss spreadsheet exports and preserves leading zeros",()=>{
 const csv=readCsv('\uFEFFFirst Name;Nachname;PLZ;Eintritt\r\n"Lea; M";Test;0412;01.01.2025');
 expect(csv.mapping[0]).toBe(0);expect(csv.rows[0][2]).toBe("0412");
 expect(()=>readCsv("A;B\n1;2;3")).toThrow();
});
it("combines identical member numbers across teams, refuses conflicting records",()=>{
 const row=[...rows[0]];row[12]="Team 3";
 const check=()=>planMembers([rows[0],row],teams,[],[],"2026-01-01");
 expect(check().people[0].squad).toHaveLength(3);row[0]="Someone else";
 expect(check().issues.length).toBeGreaterThan(0);
});
it("blocks invalid dates, name collisions and missing teams",()=>{
 const row=[...rows[0]];row[12]="Unknown";row[4]="31.02.2010";
 expect(planMembers([row],teams,[{firstName:"Anna",lastName:"TEST0",email:null}],[],"2026-02-01").issues).toHaveLength(3);
});
it("reviews 1,000 members and 1,200 private places, rechecks scope and prevents replay",async()=>{
 permission.mockResolvedValue({kind:"granted",session:{user:{id:"me",activeTenantId:"a"}}});
 db.teamSeason.findMany.mockResolvedValue(teams.map(t=>({...t,season:{startDate:t.startDate},team:{name:t.name,ageGroup:t.ageGroup}})));
 db.person.findMany.mockResolvedValue([]);db.personMembership.findMany.mockResolvedValue([]);
 const raw=JSON.stringify(rows);
 const review=await runMemberImport("a",raw,"");
 expect(review).toMatchObject({issues:[],count:1000,links:1200,done:false});
 expect(review.distribution).toHaveLength(40);
 expect(review.unassigned).toBe(0);
 vi.stubEnv("VERCEL_ENV","preview");
 try{await expect(runMemberImport("a",raw,review.digest)).rejects.toThrow("read-only")}finally{vi.unstubAllEnvs()}
 expect(db.person.createMany).not.toHaveBeenCalled();
 expect(db.personExternalIdentity.createMany).not.toHaveBeenCalled();
 expect(db.personImportContactSnapshot.createMany).not.toHaveBeenCalled();
 await expect(runMemberImport("b",raw,review.digest)).rejects.toThrow();
 await expect(runMemberImport("a",raw,"edited")).rejects.toThrow();
 permission.mockResolvedValueOnce({kind:"forbidden"});
 await expect(runMemberImport("a",raw,review.digest)).rejects.toThrow();
 expect((await runMemberImport("a",raw,review.digest)).done).toBe(true);
 const identities=db.personExternalIdentity.createMany.mock.calls[0][0].data;
 const snapshots=db.personImportContactSnapshot.createMany.mock.calls[0][0].data;
 expect(identities).toHaveLength(1000);expect(snapshots).toHaveLength(1000);
 expect(identities[0]).toMatchObject({source:"CSV:MEMBER",tenantId:"a",personId:db.person.createMany.mock.calls[0][0].data[0].id});
 expect(snapshots[0]).toMatchObject({...identities[0],sourceRecordKind:"MEMBER_DIRECTORY",fingerprint:expect.stringMatching(/^[0-9a-f]{64}$/)});
 expect(db.playerSquadMember.createMany.mock.calls[0][0].data.every((p:{isWebsiteVisible:boolean})=>!p.isWebsiteVisible)).toBe(true);
 db.personMembership.findMany.mockResolvedValue([{memberNumber:"000"}]);
 expect((await runMemberImport("a",raw,review.digest)).done).toBe(false);
 expect(db.person.createMany).toHaveBeenCalledTimes(1);
 expect(db.personExternalIdentity.createMany).toHaveBeenCalledTimes(1);
 expect(db.personImportContactSnapshot.createMany).toHaveBeenCalledTimes(1);
});
it("recognises an explicit gender column without inferring from a name or salutation",()=>{
 const csv=readCsv("Vorname;Nachname;Eintritt;Anrede;Geschlecht\nAlex;Beispiel;01.08.2024;Herr;w");
 const plan=planMembers(csv.rows.map(row=>csv.mapping.map(index=>row[index]??"")),[],[],[],"2026-12-22");
 expect(plan.issues).toEqual([]);
 expect(plan.people[0].person.gender).toBe("Weiblich");
 const noGender=readCsv("Vorname;Nachname;Eintritt;Anrede\nAlex;Beispiel;01.08.2024;Herr");
 expect(planMembers(noGender.rows.map(row=>noGender.mapping.map(index=>row[index]??"")),[],[],[],"2026-12-22").people[0].person.gender).toBeNull();
});
