import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { test, expect } from "vitest";
import { categoriesFromText, revise, canRead, measureAgenda, agendaDate, deadline, type Report } from "./workflow";

const allowed = ["owner", "lead", "member"];
const today = "2026-12-25";
function apply(old: Report | null, action: string, values: Record<string,string> = {}, actor = "owner", eligible = allowed) {
  const form = new FormData();
  for (const [key,value] of Object.entries({ ...values, action })) form.set(key,value);
  return revise(old,form,actor,eligible,today).body;
}
const fields = { title: "Test", category: "Fairplay", occurred: "2026-12-21", facts: "Testdaten" };
const initial = apply(null,"create",fields);

test("private by default, grants explicit, revoked immediately", () => {
  expect(canRead(initial,"lead",allowed)).toBe(false);
  const assigned = apply(initial,"assign",{owner:"lead",committee:"member"});
  expect(canRead(assigned,"member",allowed)).toBe(true);
  expect(canRead(assigned,"lead",["owner"])).toBe(false);
  expect(()=>apply(assigned,"assign",{owner:"member"},"lead")).toThrow();
  const revoked = apply(assigned,"assign",{owner:"owner"});
  expect(canRead(revoked,"lead",allowed)).toBe(false);
  expect(()=>apply(revoked,"note",{reason:"private"},"member")).toThrow();
  expect(()=>apply(initial,"assign",{owner:"other-tenant"})).toThrow();
  expect(()=>apply(initial,"start",{},"owner",[])).toThrow();
});
test("edits preserve original, invalid and future dates rejected", () => {
  expect(apply(initial,"edit",{...fields,title:"Neu"}).title).toBe("Neu");
  expect(initial.title).toBe("Test");
  for (const occurred of ["2026-02-30","2027-01-01",""]) {
    expect(()=>apply(initial,"edit",{...fields,occurred})).toThrow();
  }
  expect(()=>apply(null,"edit",fields)).toThrow();
  expect(()=>apply(initial,"create",fields)).toThrow();
});
test("pending work blocks closure, completed work retained after reopening", () => {
  const active = apply(initial,"start");
  const task = apply(active,"add",{measure:"Prüfen",deadline:"2026-12-22"});
  expect(deadline(task)).toBe("2026-12-22");
  expect(()=>apply(task,"close",{reason:"x"})).toThrow();
  const done = apply(task,"complete",{index:"0"});
  expect(()=>apply(done,"complete",{index:"0"})).toThrow();
  expect(()=>apply(done,"close")).toThrow();
  const closed = apply(done,"close",{reason:"erledigt"});
  expect(deadline(closed)).toBe("");
  expect(()=>apply(closed,"edit",fields)).toThrow();
  const archived = apply(closed,"archive");
  expect(()=>apply(archived,"reopen")).toThrow();
  const reopened = apply(archived,"reopen",{reason:"Nachfrage"});
  expect(reopened.state).toBe("active");
  expect(reopened.measures[0].done).toBe(true);
  expect(task.measures[0].done).toBe(false);
});

test("priority and deadline decisions require reason and retain previous version",()=>{
  const urgent=apply(initial,"triage",{priority:"urgent",due:"2026-12-30",reason:"Test"});
  expect(urgent.urgent).toBe(true);
  expect(urgent.state).toBe("active");
  expect(()=>apply(urgent,"triage",{priority:"normal"})).toThrow();
  expect(()=>apply(urgent,"triage",{priority:"urgent",due:"2026-12-15",reason:"Test"})).toThrow();
  const task=apply(urgent,"add",{measure:"Test",deadline:"2026-12-22"});
  const change={index:"0",deadline:"2026-12-26"};
  expect(()=>apply(task,"reschedule",change)).toThrow();
  const moved=apply(task,"reschedule",{...change,reason:"Änderung"});
  expect(deadline(moved)).toBe("2026-12-26");
  expect(deadline(task)).toBe("2026-12-22");
  expect(()=>apply(moved,"reschedule",{...change,reason:"Gleich"})).toThrow();
  const done=apply(moved,"complete",{index:"0"});
  expect(()=>apply(done,"reschedule",{...change,deadline:"2026-12-27",reason:"Test"})).toThrow();
  expect(deadline(done)).toBe("2026-12-30");
});
test("club category suggestions are bounded, normalized and distinct",()=>{
  expect(categoriesFromText("  Material \r\n\nFairplay ")).toEqual(["Material","Fairplay"]);
  for(const raw of [new FormData(),""," \n ","A\na","ü\nu\u0308","a".repeat(51),Array.from({length:31},(_,i)=>String(i)).join("\n")]){
    expect(()=>categoriesFromText(raw)).toThrow();
  }
});

import { canManage, upcoming } from "./workflow";
test("additional readers may document observations but cannot decide, edit or change access",()=>{
  const body=apply(initial,"assign",{owner:"lead",committee:"member"});
  expect(canManage(body,"member")).toBe(false);
  expect(canManage(body,"lead")).toBe(true);
  expect(canManage(body,"owner")).toBe(true);
  expect(apply(body,"note",{reason:"Test"},"member")).toEqual(body);
  for(const action of ["edit","triage","add","assign","close","restrict"]){
    expect(()=>apply(body,action,{...fields,title:"Änderung",reason:"Test",measure:"Test",deadline:today,priority:"urgent",owner:"member"},"member")).toThrow(/Fallleitung/);
  }
  const closed=apply(body,"close",{reason:"Test"},"lead");
  expect(()=>apply(closed,"reopen",{reason:"Test"},"member")).toThrow();
  expect(()=>apply(closed,"archive",{},"member")).toThrow();
  expect(()=>apply(closed,"restrict",{reason:"Test"},"lead")).toThrow();
  for(const previous of [closed,apply(closed,"archive")]){
    expect(()=>apply(previous,"restrict")).toThrow();
    const restricted=apply(previous,"restrict",{reason:"Test"});
    expect(restricted.state).toEqual(previous.state);
    expect(restricted.owner).toBe("owner");
    expect(restricted.readers).toEqual(["owner"]);
    expect(canRead(restricted,"lead",allowed)).toBe(false);
    expect(()=>apply(restricted,"reopen",{reason:"Test"},"lead")).toThrow();
    expect(previous.readers).toHaveLength(3);
  }
});
test("seven local calendar days including today, excluding overdue dates and blanks",()=>{
  for(const date of ["","2026-12-24","2027-01-01","invalid"])expect(upcoming(date,today)).toBe(false);
  for(const date of [today,"2026-12-31"])expect(upcoming(date,today)).toBe(true);
  expect(upcoming("2027-01-02","2026-12-28")).toBe(true);
});
test("edits list changed fields without repeating private text in labels or details",()=>{
  const f=new FormData();
  for(const [k,v] of Object.entries({...fields,action:"edit",facts:"Privater Testtext",title:"Vertraulich"}))f.set(k,v);
  const result=revise(initial,f,"owner",allowed,today);
  expect(result.detail).toEqual("Kurztitel · Sachverhalt");
  expect(()=>apply(initial,"edit",fields)).toThrow(/Keine Änderungen/);
});

test("follow-up records an outcome and keeps independent measures and deadlines",()=>{
  const team=apply({...initial,due:"2026-12-23"},"assign",{owner:"lead",committee:"member"});
  const before=apply(team,"add",{measure:"Besprechen",deadline:"2026-12-28"});
  const result={reason:"Termin geprüft",next:"2027-01-06"};
  const updated=apply(before,"followup",result,"lead");
  expect(before.due).toBe("2026-12-23");
  expect(updated.due).toBe(result.next);
  expect(deadline(updated)).toBe("2026-12-28");
  expect(updated.measures).toEqual(before.measures);
  expect(()=>apply(before,"followup",result,"member")).toThrow();
  expect(()=>apply(before,"followup",{reason:" "})).toThrow();
  expect(()=>apply(before,"followup",{...result,next:today})).toThrow();
  const cleared=apply(before,"followup",{reason:"Geprüft"});
  expect(cleared.due).toBe("");
  expect(()=>apply(cleared,"followup",result)).toThrow();
  expect(()=>apply(cleared,"close",{reason:"Test"})).toThrow();
});

test("single value case fields reject conflicting inputs",()=>{
  const data=new FormData();
  data.set("action","assign");
  data.append("owner","owner");
  data.append("owner","lead");
  expect(()=>revise(initial,data,"owner",allowed,today)).toThrow();
});

test("responsibility is limited to the current case and never modifies reader or decision rights",()=>{
  const fields={measure:"Test",deadline:"2026-12-26",responsible:"member"};
  expect(()=>apply(initial,"add",fields)).toThrow();
  const group=apply(initial,"assign",{owner:"lead",committee:"member"});
  expect(()=>apply(group,"add",fields,"lead",["lead","owner"])).toThrow();
  const task=apply(group,"add",fields,"lead");
  expect(task.readers).toEqual(group.readers);
  expect(task.measures[0].responsible).toBe("member");
  expect(()=>apply(task,"complete",{index:"0"},"member")).toThrow();
  expect(()=>apply(task,"delegate",{index:"0",responsible:"other",reason:"Test"})).toThrow();
  const moved=apply(task,"delegate",{index:"0",responsible:"owner",reason:"Test"});
  expect(moved.measures[0].responsible).toBe("owner");
  const revoked=apply(task,"assign",{owner:"lead"});
  expect(revoked.measures[0].responsible).toBeUndefined();
  expect(canRead(revoked,"member",allowed)).toBe(false);
  expect(task.measures[0].responsible).toBe("member");
  const done=apply(task,"complete",{index:"0",result:"Test"});
  expect(()=>apply(done,"delegate",{index:"0",responsible:"owner",reason:"Test"})).toThrow();
});

const assignedTask=apply(apply(initial,"assign",{owner:"lead",committee:"member"}),"add",{
  measure:"Fiktive Prüfung",deadline:"2026-12-28",responsible:"member",
});
const feedback={index:"0",result:"Fiktives Ergebnis"};
test("the delegated reader can report progress, only leadership decides and a handback keeps the deadline",()=>{
  const reported=apply(assignedTask,"sendResult",feedback,"member");
  expect(reported.measures[0].feedback).toEqual({author:"member",result:feedback.result});
  expect(deadline(reported)).toBe("2026-12-28");
  expect(()=>apply(reported,"sendResult",feedback,"member")).toThrow();
  expect(()=>apply(reported,"close",{reason:"Test"},"lead")).toThrow();
  expect(()=>apply(reported,"reviseResult",{index:"0",reason:"Test"},"member")).toThrow();
  expect(()=>apply(reported,"complete",{index:"0"},"member")).toThrow();
  expect(()=>apply(reported,"complete",feedback,"lead")).toThrow();
  expect(()=>apply(reported,"delegate",{index:"0",responsible:"lead",reason:"Test"})).toThrow();
  expect(()=>apply(reported,"reviseResult",{index:"0",reason:" "})).toThrow();
  const returned=apply(reported,"reviseResult",{index:"0",reason:"Begründung ergänzen"},"lead");
  expect(returned.measures[0].changes).toBe("Begründung ergänzen");
  expect(returned.measures[0].feedback).toBeUndefined();
  const revised=apply(returned,"sendResult",{index:"0",result:"Ergänzt"},"member");
  expect(revised.measures[0].changes).toBeUndefined();
  const complete=apply(revised,"complete",{index:"0"},"lead");
  expect(complete.measures[0].done).toBe(true);
  expect(complete.measures[0].feedback).toBeUndefined();
  expect(()=>apply(complete,"sendResult",feedback,"member")).toThrow();
  expect(apply(complete,"close",{reason:"Test"}).state).toBe("closed");
});
test("reporting cannot confer access or substitute for someone else",()=>{
  expect(()=>apply(assignedTask,"sendResult",feedback,"owner")).toThrow();
  expect(()=>apply(assignedTask,"sendResult",feedback,"member",["lead","owner"])).toThrow();
  expect(()=>apply(assignedTask,"sendResult",{index:"0",result:" "},"member")).toThrow();
  expect(()=>apply(assignedTask,"sendResult",{...feedback,index:"1"},"member")).toThrow();
  const unassigned=apply(assignedTask,"delegate",{index:"0",reason:"Test"});
  expect(()=>apply(unassigned,"sendResult",feedback,"member")).toThrow();
  const reported=apply(assignedTask,"sendResult",feedback,"member");
  const revoked=apply(reported,"assign",{owner:"lead"});
  expect(revoked.measures[0].feedback).toBeUndefined();
  expect(revoked.measures[0].done).toBe(false);
  expect(()=>apply(revoked,"sendResult",feedback,"member")).toThrow();
});

test("the next seven days include today and cross the year independently of overdue work",()=>{
  const row={due:"2026-12-20",nextDue:"2027-01-01",state:"active"} as const;
  expect(agendaDate(row,"2026-12-26")).toBe("2027-01-01");
  expect(agendaDate(row,"2026-12-25")).toBe("");
  expect(agendaDate(row,"2027-01-01")).toBe("2027-01-01");
  expect(agendaDate(row,"2027-01-02")).toBe("");
  expect(agendaDate({...row,nextDue:""},"2026-12-26")).toBe("");
  expect(agendaDate({...row,state:"closed"},"2026-12-26")).toBe("");
  expect(agendaDate({...row,state:"archived"},"2026-12-26")).toBe("");
});

test("closed and archived ACLs allow only the creator to remove individual grants",()=>{
  const assigned=apply(initial,"assign",{owner:"lead",committee:"member"});
  const closed=apply(assigned,"close",{reason:"Test"});
  const values={reader:"lead",reason:"Rollenwechsel"};
  expect(()=>apply(assigned,"revoke",values)).toThrow();
  for(const before of [closed,apply(closed,"archive")]){
    const reduced=apply(before,"revoke",values,"owner",["member","owner"]);
    expect(reduced).toEqual({...before,readers:["owner","member"],owner:"owner"});
    expect(before.readers).toEqual(allowed);
    expect(canRead(reduced,"lead",allowed)).toBe(false);
    expect(canRead(reduced,"member",allowed)).toBe(true);
    expect(()=>apply(reduced,"reopen",{reason:"Test"},"lead")).toThrow();
    expect(()=>apply(reduced,"revoke",values)).toThrow();
    for(const actor of ["lead","member"])expect(()=>apply(before,"revoke",values,actor)).toThrow();
    const invalid:Record<string,string>[]= [{reader:"owner"},{reader:"other"},{reason:" "},{owner:"member"},{committee:"other"}];
    for(const patch of invalid)
      expect(()=>apply(before,"revoke",{...values,...patch})).toThrow();
    expect(()=>apply(before,"restrict",values)).toThrow();
    const memberRemoved=apply(before,"revoke",{...values,reader:"member"});
    expect(memberRemoved.owner).toBe("lead");
    expect(memberRemoved.readers).toEqual(["owner","lead"]);
  }
});

test("case access changes reject duplicates, files and replay without changes",()=>{
  for(const entries of [["member","member"],["lead"],["owner"],["unknown"],[new Blob(["test"])]]){
    const data=new FormData();
    data.set("action","assign");
    data.set("owner","lead");
    for(const entry of entries)data.append("committee",entry);
    expect(()=>revise(initial,data,"owner",allowed,today)).toThrow();
  }
  const group=apply(initial,"assign",{owner:"lead",committee:"member"});
  expect(()=>apply(group,"assign",{owner:"lead",committee:"member"})).toThrow();
  const back=apply(group,"assign",{owner:"owner",committee:"member"});
  expect(back.readers).toEqual(["owner","member"]);
});

test("measure ordering preserves revision indices, delegation and independent confirmation",()=>{
  const report=apply(initial,"assign",{owner:"lead",committee:"member"});
  report.measures=[
    {title:"Erledigt",due:"2026-12-21",done:true},
    {title:"Leitung",due:today,done:false},
    {title:"Bericht",due:"2026-12-23",done:false,responsible:"member",feedback:{author:"member",result:"Test"}},
    {title:"Offen",due:"2026-12-23",done:false,responsible:"member"}
  ];
  const team=measureAgenda(report,"member");
  expect(team.map(e=>e.index)).toEqual([2,3,1,0]);
  expect(team.filter(e=>e.mine).map(e=>e.index)).toEqual([3]);
  expect(team.some(e=>e.review)).toBe(false);
  const lead=measureAgenda(report,"lead");
  expect(lead.filter(e=>e.mine).map(e=>e.index)).toEqual([1]);
  expect(lead.filter(e=>e.review).map(e=>e.index)).toEqual([2]);
  const body=apply(report,"complete",{index:String(lead[0]!.index)},"lead");
  expect(body.measures.map(m=>m.done)).toEqual([true,false,true,false]);
  expect(report.measures.map(m=>m.done)).toEqual([true,false,false,false]);
});

// Exercise native resolution as documented. The script only prints SQL.
// Vitest's TypeScript resolver would hide an extensionless runtime import.
test.skipIf(Number(process.versions.node.split(".")[0])<24)("Node 24 prints a guarded synthetic seed without application services",()=>{
  const sql=execFileSync(process.execPath,["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON","scripts/stage/discipline-fixtures.mjs"],{
    encoding:"utf8",env:{NODE_ENV:"test"},timeout:5000
  });
  const fixtures = ["inventory","template","request"].map(name =>
    readFileSync("scripts/stage/"+name+"-fixtures.sql","utf8")
  );
  for (const seed of [sql,...fixtures]) {
    expect(seed).toContain("current_database() <> 'sce_acceptance'");
    expect(seed).toContain("id='sce-stage-fca' AND key='fc-allschwil-stage' AND status='ACTIVE'");
    expect(seed).toContain("INTO STRICT admin_id");
    expect(seed).toContain('a."orgUnitId" IS NULL AND a."scopeMode" IS NULL');
    expect(seed).toContain("p.scope='TENANT' AND p.key='users.manage_memberships'");
    expect(seed).toContain('denied."tenantId"=m."tenantId" AND denied."userId"=u.id');
    expect(seed).toContain(`denied."permissionId"=p.id AND denied.effect='DENY' AND p."grantableByAdmin"`);
    expect(seed).toContain("ON CONFLICT DO NOTHING");
  }
  const ids=Array.from(sql.matchAll(/'([a-f0-9-]{36})',\d+,'\{/g),m=>m[1]);
  expect(new Set(ids).size).toBe(9);
  expect(ids).toHaveLength(31);
  expect(sql.match(/"sample":true/g)).toHaveLength(ids.length);
});

test("replacing a deactivated lead preserves selected readers and returns their task without automatic re-grant",()=>{
  const assigned=apply(initial,"assign",{owner:"lead",committee:"member"});
  const tasked=apply(assigned,"add",{measure:"Abklärung",deadline:"2026-12-28",responsible:"lead"});
  const active=["owner","member"];
  expect(canRead(tasked,"lead",active)).toBe(false);
  expect(()=>apply(tasked,"assign",{owner:"member"},"member",active)).toThrow();
  expect(()=>apply(tasked,"assign",{owner:"lead"},"owner",active)).toThrow();
  const recovered=apply(tasked,"assign",{owner:"owner",committee:"member"},"owner",active);
  expect(recovered.readers).toEqual(["owner","member"]);
  expect(canRead(recovered,"lead",allowed)).toBe(false);
  expect(recovered.measures[0].responsible).toBeUndefined();
  expect(measureAgenda(recovered,"owner")[0].mine).toBe(true);
  expect(tasked.measures[0].responsible).toBe("lead");
});
