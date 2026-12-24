import {expect,it} from "vitest";
import {mapAuditLogToTimelineEntry} from "../task-timeline-mapper";

it("renders rank and status transitions without exposing arbitrary audit fields",()=>{
  const entry=mapAuditLogToTimelineEntry({id:"1",actorUserId:"a",action:"ORDER_CHANGED",
    beforeJson:{position:3},afterJson:{position:1,visibleUserRefs:["private"]},createdAt:new Date(0)},"Anna",new Map());
  expect(entry.details).toContain("Position: 3 → 1");
  expect(JSON.stringify(entry)).not.toContain("private");
  const status=mapAuditLogToTimelineEntry({id:"2",actorUserId:"b",action:"TASK_COMPLETED",
    beforeJson:{status:"OPEN"},afterJson:{status:"DONE"},createdAt:new Date(0)},"Ben",new Map());
  expect(status.details).toContain("Status: Offen → Erledigt");
});
