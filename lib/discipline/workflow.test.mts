import { test, expect } from "vitest";
import { revise, canRead, deadline, type Report } from "./workflow";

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
