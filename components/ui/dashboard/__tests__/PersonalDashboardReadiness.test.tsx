// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { PersonalAttentionItem } from "@/lib/dashboard/personal-attention";
import { PersonalAttention } from "../PersonalAttention";
import { PersonalTasksPreview } from "../PersonalTasksPreview";

vi.mock("next-intl/server", async () => {
  const { createTranslator } = await import("next-intl");
  const { default: messages } = await import("@/messages/de.json");
  return {
    getTranslations: async (namespace: "PersonalDashboard.attention" | "PersonalDashboard.tasks") =>
      createTranslator({ locale: "de", messages, namespace }),
  };
  it("does not fabricate urgency for a legacy, unavailable or zero-count snapshot", async () => {
    render(await PersonalTasksPreview({ embedded: true, totalCount: 0, urgency: { overdueCount: 0, dueTodayCount: 0 }, previewItems: [] }));
    expect(screen.queryByTestId("personal-task-urgency")).toBeNull();
  });
});

const item: PersonalAttentionItem = {
  id: "attendance", sourceType: "ATTENDANCE_RESPONSE", title: "Zusagen prüfen",
  summary: "Training U14", deepLink: "/dashboard/kalender", contextLabel: null,
  urgency: "overdue", urgent: true, dueAt: null, actionLabel: null, presentationStatus: null,
};

describe("personal dashboard previews", () => {
  it("keeps available alerts and announces a partial result", async () => {
    render(await PersonalAttention({
      items: [item], totalCount: 1, viewAllHref: null, operationalSourcesDegraded: true,
    }));
    expect(screen.getByRole("status")).toHaveTextContent(/nicht geladen/);
    expect(screen.getByRole("listitem")).toBeVisible();
    expect(screen.getByRole("link", { name: /Überfällig.*Zusagen prüfen.*Training U14/ }))
      .toHaveAttribute("href", item.deepLink);
  });

  it("avoids duplicate urgency announcements and false warnings", async () => {
    render(await PersonalAttention({
      items: [{ ...item, presentationStatus: "Überfällig seit Montag" }],
      totalCount: 1, viewAllHref: null,
    }));
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByRole("link")).toHaveAccessibleName("Zusagen prüfen. Überfällig seit Montag");
  });

  it("includes task context in the link and leaves read-only items unlinked", async () => {
    const task = { id: "a", title: "Bericht", subtitle: "U14", metaLine: "Montag", sourceLabel: "Aufgabe" };
    render(await PersonalTasksPreview({
      embedded: true,
      previewItems: [
        { ...task, href: "/dashboard/aufgaben/a" },
        { ...task, id: "b", subtitle: "U15", href: null },
      ],
    }));
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.getByRole("link", { name: /Bericht.*U14.*Montag/ })).toHaveAttribute("href", "/dashboard/aufgaben/a?returnTo=%2Fdashboard");
    expect(screen.getByText(/U15/)).toBeVisible();
  });
  it("shows true workflow status, an explicit undated label and bounded result navigation", async () => {
    render(await PersonalTasksPreview({
      embedded: true, totalCount: 6, urgency: { overdueCount: 4, dueTodayCount: 1 },
      previewItems: [{ id: "task", title: "Neue Aufgabe", subtitle: null, metaLine: null,
        href: "/dashboard/aufgaben/task", sourceLabel: "Aufgabe", workflowStatus: "IN_PROGRESS",
        deadline: { kind: "NONE", dateLabel: null } }],
    }));
    expect(screen.getByRole("status")).toHaveTextContent("4 überfällige Aufgaben");
    expect(screen.getByRole("status")).toHaveTextContent("1 heute fällige Aufgabe");
    expect(screen.getByText("In Bearbeitung")).toBeVisible();
    expect(screen.getByText("Ohne Termin")).toBeVisible();
    expect(screen.getByRole("link", { name: "1 von 6 Aufgaben anzeigen" })).toHaveAttribute("href", "/dashboard/aufgaben?bereich=meine&filter=tasks");
  });

  it("does not fabricate urgency for a legacy, unavailable or zero-count snapshot", async () => {
    render(await PersonalTasksPreview({ embedded: true, totalCount: 0, urgency: { overdueCount: 0, dueTodayCount: 0 }, previewItems: [] }));
    expect(screen.queryByTestId("personal-task-urgency")).toBeNull();
  });
});
