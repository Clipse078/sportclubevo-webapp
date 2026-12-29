import { expect, it } from "vitest";
import { journalNote } from "../journal-note";

it("explains reopening with the saved reason", () => {
  expect(journalNote("REOPENED", { status:"DONE" }, { status:"OPEN", reason:"Nachtrag" }))
    .toBe("Erledigt → Offen · Nachtrag");
});
it("shows only recognised labels and no document content", () => {
  expect(journalNote("RELATION_INSERT", null, {source:"TargetDocumentReference", title:"secret"})).toBe("Dokument");
  expect(journalNote("UPDATE", {}, {fields:["title","responsiblePersonId","privateId"], reason:"secret"}))
    .toBe("Titel · Verantwortlich");
  expect(journalNote("UPDATE", null, null)).toBe("");
});
it("shows reorder and backlog direction", () => {
  expect(journalNote("ORDER_CHANGED", {position:3}, {position:1})).toBe("Position 3 → 1");
  expect(journalNote("BACKLOG_CHANGED", {}, {position:1})).toBe("In den Backlog verschoben");
  expect(journalNote("BACKLOG_CHANGED", {position:1}, {})).toBe("Aus dem Backlog geholt");
});
