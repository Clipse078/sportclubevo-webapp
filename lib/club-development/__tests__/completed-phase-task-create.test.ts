import { expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/club-development/sprints/[id]/tasks/create/route";
import { createTask } from "@/lib/tasks/task-service";
import { addTaskToSprint } from "@/lib/club-development/sprints/sprint-service";

vi.mock("@/lib/permissions/require-strategic-api-context", () => ({
  requireStrategicApiContext: async () => ({ ok: true, context: { actor: { userId: "qa" }, tenantId: "club" } }),
}));
vi.mock("@/lib/club-development/sprints/queries", () => ({
  getDevelopmentSprintById: async () => ({ status: "COMPLETED" }),
  hasSprintManagePermission: () => true,
}));
vi.mock("@/lib/tasks/task-service", () => ({ createTask: vi.fn() }));
vi.mock("@/lib/club-development/sprints/sprint-service", () => ({ addTaskToSprint: vi.fn() }));

it("rejects a stale create form before writing a task for an already completed phase", async () => {
  const request = new NextRequest("https://example.test/", { method: "POST", body: JSON.stringify({ title: "QA" }) });
  const response = await POST(request, { params: Promise.resolve({ id: "phase" }) });
  expect(response.status).toBe(409);
  expect(createTask).not.toHaveBeenCalled();
  expect(addTaskToSprint).not.toHaveBeenCalled();
});
