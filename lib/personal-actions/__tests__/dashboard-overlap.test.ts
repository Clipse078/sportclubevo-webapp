import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadPersonalActionsWithCounts } from "../load-personal-actions";
import { inboxPage } from "../inbox-page";
import { formatPersonalInboxRangeSummary } from "../presentation";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const mocks = vi.hoisted(() => ({
  ids: vi.fn(), tasks: vi.fn(), count: vi.fn(), attendance: vi.fn(), requirements: vi.fn(), snapshot: vi.fn(),
}));
vi.mock("../sources", () => ({ personalActionSources: [] }));
vi.mock("../load-context", () => ({ resolvePersonalActionSourceContext: (args: unknown) => args }));
vi.mock("@/lib/participation/authorization", () => ({ getAuthorizedPersonIdsForUser: mocks.ids }));
vi.mock("@/lib/participation/request-scoped-person-ids", () => ({ getAuthorizedPersonIdsForUserInRequest: mocks.ids }));
vi.mock("../sources/task-source", () => ({
  taskPersonalActionSource: { loadActionable: mocks.tasks, countActionable: mocks.count },
  mapTaskToPersonalAction: (t: object) => ({ ...t, sourceType: "TASK" }),
}));
vi.mock("../sources/attendance-source", () => ({ attendancePersonalActionSource: { loadActionable: mocks.attendance } }));
vi.mock("../sources/requirement-source", () => ({ requirementPersonalActionSource: { loadActionable: mocks.requirements } }));
vi.mock("@/lib/tasks/my-open-tasks-personal-actions", () => ({ loadMyOpenTaskSnapshot: mocks.snapshot }));
vi.mock("@/lib/tasks/visibility", () => ({
  hasTaskPermission: (ctx: {permissionKeys: string[]}, key: string) => ctx.permissionKeys.includes(key),
}));

const actor = { tenantId: "a", userId: "reader", permissionKeys: [PERMISSIONS.TASKS_VIEW], now: new Date("2027-01-01T10:00:00Z") };
const zone = "Europe/Zurich";
const rows = (sourceType: string, count: number) => Array.from({length:count}, (_,i) => ({
  id: sourceType + i, sourceType, dueAt: "2026-12-25T11:00:00Z", priority: "HIGH",
}));

describe("independent personal action limits", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.ids.mockResolvedValue(["child"]);
    mocks.tasks.mockResolvedValue(rows("TASK",50));
    mocks.count.mockResolvedValue(50);
    mocks.attendance.mockResolvedValue(rows("ATTENDANCE_RESPONSE",10));
    mocks.requirements.mockResolvedValue(rows("REQUIREMENT",50));
    mocks.snapshot.mockResolvedValue({count:1, tasks:[{id:"undated", dueAt:null, assignedAt:"2026-12-01T00:00:00Z"}]});
  });

  it("does not let 50 tasks exhaust the separate attendance and form sources", async () => {
    const split = await loadPersonalActionsWithCounts({...actor,limit:50,dashboardMode:"split"});
    expect(split.actions).toHaveLength(110);
    expect(split.counts.totalActionable).toBe(110);
    const mixed = await loadPersonalActionsWithCounts({...actor,limit:50});
    expect(mixed.actions).toHaveLength(50);
    expect(mixed.counts.totalActionable).toBe(110);
  });

  it("leaves task reads to the live panel and preserves the authorised family scope", async () => {
    const result = await loadPersonalActionsWithCounts({...actor,limit:50,dashboardMode:"attention-only"});
    expect(mocks.tasks).not.toHaveBeenCalled();
    expect(mocks.count).not.toHaveBeenCalled();
    expect(result.counts).toMatchObject({taskActionable:0,attendanceActionable:10,requirementActionable:50});
    expect(mocks.attendance).toHaveBeenCalledWith(expect.objectContaining({tenantId:"a",userId:"reader",authorizedPersonIds:["child"]}));
  });

  it("shows the undated task in its filter without loading 60 unrelated obligations", async () => {
    const filtered = await inboxPage(actor,"tasks",undefined,zone);
    expect(filtered.items.map(item=>item.id)).toEqual(["undated"]);
    expect(filtered.total).toBe(1);
    expect(mocks.ids).not.toHaveBeenCalled();
    expect(mocks.requirements).not.toHaveBeenCalled();
    expect(mocks.attendance).not.toHaveBeenCalled();
    const first = await inboxPage(actor,"all","1",zone);
    const second = await inboxPage(actor,"all","2",zone);
    expect(first.total).toBe(61);
    expect(second.items.at(-1)?.id).toBe("undated");
    expect(new Set([...first.items,...second.items].map(item=>item.id)).size).toBe(61);
    expect(formatPersonalInboxRangeSummary(second.items.length,second.total,2)).toBe("51–61 von 61");
    expect(formatPersonalInboxRangeSummary(1,101,3)).toBe("101 von 101");
  });

  it("never requests a task snapshot for an actor without tasks.view", async () => {
    const filtered = await inboxPage({...actor,permissionKeys:[]},"tasks","1",zone);
    expect(filtered.total).toBe(0);
    expect(mocks.snapshot).not.toHaveBeenCalled();
    const forms = await inboxPage(actor,"requirements","1",zone);
    expect(forms.total).toBe(50);
    expect(mocks.attendance).not.toHaveBeenCalled();
    expect(mocks.snapshot).not.toHaveBeenCalled();
  });
});
