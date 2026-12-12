import { describe, expect, it } from "vitest";
import { resolveTaskReturnPath, personalTaskReturnLabel } from "@/lib/tasks/personal-task-return";
import { taskWorkspaceHref, parseTaskWorkspaceReturnTo, withTaskReturnTo } from "@/lib/tasks/task-navigation";
import { sanitizeInternalAppReturnPath } from "@/lib/navigation/safe-internal-app-return-path";

describe("task workspace navigation", () => {
  it("appends safe returnTo for sprint board deep links", () => {
    const href = taskWorkspaceHref("task-1", {
      returnTo: "/vereinsleitung/sprints/my-sprint/board",
    });
    expect(href).toBe(
      "/dashboard/aufgaben/task-1?returnTo=%2Fvereinsleitung%2Fsprints%2Fmy-sprint%2Fboard",
    );
  });

  it("rejects open redirects in returnTo", () => {
    expect(sanitizeInternalAppReturnPath("https://evil.example")).toBeNull();
    expect(sanitizeInternalAppReturnPath("/vereinsleitung/sprints/ok")).toBe(
      "/vereinsleitung/sprints/ok",
    );
  });

  it("parses returnTo search param", () => {
    expect(parseTaskWorkspaceReturnTo({ returnTo: "/vereinsleitung/sprints/x" })).toBe(
      "/vereinsleitung/sprints/x",
    );
  });
});
describe("personal task origins", () => {
  it.each([
    ["/dashboard", "Zurück zum Dashboard"],
    ["/dashboard/aufgaben?bereich=meine&filter=tasks", "Zurück zu meinen Aufgaben"],
    ["/dashboard/mein-programm?ansicht=kalender&monat=2027-01&teams=one%2Ctwo&quelle=aufgaben&tag=2027-01-02", "Zurück zum Kalender"],
  ])("round trips %s through a task and subtask", (origin, label) => {
    const link = withTaskReturnTo(taskWorkspaceHref("task-1"), origin);
    const params = new URLSearchParams(link.split("?")[1]);
    const back = resolveTaskReturnPath(parseTaskWorkspaceReturnTo(Object.fromEntries(params)));
    expect(back).toBe(origin);
    expect(personalTaskReturnLabel(back)).toBe(label);
    expect(taskWorkspaceHref("task-2", { returnTo: back })).toBe(link.replace("task-1", "task-2"));
  });

  it.each([
    "/dashboard/aufgaben?bereich=meine&filter=unknown",
    "/dashboard/aufgaben?bereich=meine&extra=a",
    "/dashboard/mein-programm?ansicht=kalender&monat=2027-02&tag=2027-02-30",
    "/dashboard/mein-programm?ansicht=kalender&monat=2027-01&tag=2027-02-01",
    "https://example.org", "//example.org", "/dashboard?next=/other",
  ])("ignores unsupported return destinations %s", (path) => {
    expect(resolveTaskReturnPath(path)).toBeNull();
  });

  it.each(["/dashboard/aufgaben/anforderung/r1", "/dashboard/training", "/dashboard/aufgaben/neu", "/dashboard/aufgaben/a#comment-1", "/dashboard/aufgaben/a?returnTo=existing"])("preserves %s", (href) => {
    expect(withTaskReturnTo(href, "/dashboard")).toBe(href);
  });

  it("retains plain legacy sprint returns", () => {
    expect(resolveTaskReturnPath("/vereinsleitung/sprints/x")).toBe("/vereinsleitung/sprints/x");
  });
});
