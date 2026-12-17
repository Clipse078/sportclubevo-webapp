import { pendenzReference } from "../pendenz-reference";
import { describe, expect, it } from "vitest";
import {
  workspacePendenzenCounts,
  countOpenPendenzen,
  countOverduePendenzen,
  dedupePendenzKeys,
  filterPendenzen,
  formatOpenPendenzenCountLabel,
  mergeMeetingPendenzen,
} from "@/lib/meetings/meeting-pendenzen";
import { MeetingActionStatus, TaskStatus } from "@prisma/client";

const meeting = {
  id: "m1",
  title: "Sitzung A",
  slug: "sitzung-a",
  meetingDate: new Date("2026-06-01T18:00:00Z"),
};

describe("meeting-pendenzen", () => {
  it("formats singular and plural open count labels", () => {
    expect(formatOpenPendenzenCountLabel(0)).toBe("Keine offenen Pendenzen");
    expect(formatOpenPendenzenCountLabel(1)).toBe("1 offene Pendenz");
    expect(formatOpenPendenzenCountLabel(2)).toBe("2 offene Pendenzen");
  });

  it("dedupes by source id keys", () => {
    const rows = mergeMeetingPendenzen({
      meeting,
      actions: [
        {
          id: "a1",
          title: "Massnahme 1",
          description: null,
          expectedOutcome: null,
          owner: "Max",
          dueDate: null,
          status: MeetingActionStatus.OPEN,
          statusLabel: "Offen",
        },
      ],
      tasks: [
        {
          id: "t1",
          title: "Aufgabe 1",
          description: null,
          dueAt: null,
          status: TaskStatus.OPEN,
          statusLabel: "Offen",
          assigneeLabels: ["Lea"],
          contextReference: null,
        },
      ],
    });
    expect(dedupePendenzKeys(rows).sort()).toEqual(["aufgabe:t1", "massnahme:a1"]);
    expect(countOpenPendenzen(rows)).toBe(2);
    const reference = pendenzReference("AUFGABE", "t1");
    for (const query of [reference.replaceAll("-", "‑"), reference.replace(/\D/g, ""), " lea ", "AUFGABE 1"]) {
      expect(filterPendenzen(rows, "open", query).map(row => row.sourceId)).toEqual(["t1"]);
    }
    const closed = rows.map(row => ({ ...row, isTerminal: true }));
    expect(filterPendenzen(closed, "open", reference)).toEqual([]);
    expect(filterPendenzen(closed, "all", reference)).toHaveLength(1);
    expect(filterPendenzen(rows, "all", "  ")).toEqual(rows);
  });

  it("marks overdue from deadline and non-terminal status", () => {
    const rows = mergeMeetingPendenzen({
      meeting,
      now: new Date("2026-07-01"),
      actions: [
        {
          id: "a2",
          title: "Spät",
          description: null,
          expectedOutcome: null,
          owner: null,
          dueDate: new Date("2026-06-15"),
          status: MeetingActionStatus.OPEN,
          statusLabel: "Offen",
        },
      ],
      tasks: [],
    });
    expect(rows[0]?.isOverdue).toBe(true);
    expect(filterPendenzen(rows, "open")).toHaveLength(1);
    expect(countOverduePendenzen(rows)).toBe(1);
  });

  it("excludes terminal statuses from open filter", () => {
    const rows = mergeMeetingPendenzen({
      meeting,
      actions: [
        {
          id: "a3",
          title: "Erledigt",
          description: null,
          expectedOutcome: null,
          owner: null,
          dueDate: null,
          status: MeetingActionStatus.DONE,
          statusLabel: "Erledigt",
        },
      ],
      tasks: [],
    });
    expect(filterPendenzen(rows, "open")).toHaveLength(0);
    expect(filterPendenzen(rows, "all")).toHaveLength(1);
  });
});

describe("meeting workspace counters", () => {
  const actions = [{id: "one", status: MeetingActionStatus.OPEN, dueDate: new Date("2026-01-01")}];
  const now = new Date("2026-03-01");
  const initial = { open: 103, overdue: 3 };
  it("starts with the server totals and updates actions before opening follow-ups", () => {
    expect(workspacePendenzenCounts(actions, actions, initial, null, now)).toEqual(initial);
    expect(workspacePendenzenCounts(actions, [], initial, null, now)).toEqual({ open: 102, overdue: 2 });
  });
  it("uses only the latest authorized task totals once available", () => {
    expect(workspacePendenzenCounts(actions, actions, initial, {open:0, overdue:0}, now))
      .toEqual({open:1, overdue:1});
    expect(workspacePendenzenCounts(actions, [], initial, {open:2, overdue:0}, now))
      .toEqual({open:2, overdue:0});
  });
  it("supports callers without initial counts and deduplicates repeated actions", () => {
    expect(workspacePendenzenCounts([], [...actions, ...actions], {}, null, now))
      .toEqual({open:1, overdue:1});
  });
});

it("keeps date-only actions current through the club day while honoring timed task deadlines",()=>{
  const dueDate = new Date("2030-07-01");
  const actions = [{id:"a",title:"Action",description:null,expectedOutcome:null,owner:null,
    dueDate,status:MeetingActionStatus.OPEN,statusLabel:"Open"}];
  const tasks = [{id:"t",title:"Task",description:null,assigneeLabels:[],contextReference:null,
    dueAt:new Date("2030-07-01T18:00:00Z"),status:TaskStatus.OPEN,statusLabel:"Open"}];
  const before = new Date("2030-07-01T21:59:59Z");
  const midnight = new Date("2030-07-01T22:00:00Z");
  for(const [now,timeZone,late] of [[before,"Europe/Zurich",false],[midnight,"Europe/Zurich",true],[midnight,"America/New_York",false]] as const){
    const rows=mergeMeetingPendenzen({meeting,actions,tasks,now,timeZone});
    expect(rows.find(row=>row.sourceId==="a")?.isOverdue).toBe(late);
    expect(rows.find(row=>row.sourceId==="t")?.isOverdue).toBe(true);
    expect(workspacePendenzenCounts(actions,actions,{},null,now,timeZone).overdue).toBe(Number(late));
  }
});
