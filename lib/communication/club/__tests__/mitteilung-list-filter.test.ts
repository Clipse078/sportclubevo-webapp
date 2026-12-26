import { expect, test } from "vitest";
import { mitteilungListFilter } from "../mitteilung-list-filter";

test("filters scheduled items before pagination and sorts by the next scheduled time", () => {
  expect(mitteilungListFilter("test-club", "SCHEDULED", true)).toEqual({
    where: { status: { in: ["DRAFT"] }, publicationSchedule: { is: {
      tenantId: "test-club", status: { in: ["SCHEDULED", "PROCESSING"] },
    } } },
    orderBy: [{ publicationSchedule: { scheduledAt: "asc" } }, { id: "asc" }],
  });
});

test("keeps old draft links while separating unscheduled drafts", () => {
  expect(mitteilungListFilter("test-club", "DRAFT", true)?.where).toEqual({ status: { in: ["DRAFT"] } });
  expect(mitteilungListFilter("test-club", "UNSCHEDULED", true)?.where).toMatchObject({
    status: { in: ["DRAFT"] },
    AND: [{ OR: [{ publicationSchedule: null }, { publicationSchedule: { isNot: {
      tenantId: "test-club", status: { in: ["SCHEDULED", "PROCESSING"] },
    } } }] }],
  });
});

test("read-only access cannot query either unpublished phase", () => {
  expect(mitteilungListFilter("test-club", "SCHEDULED", false)).toBeNull();
  expect(mitteilungListFilter("test-club", "UNSCHEDULED", false)).toBeNull();
  expect(mitteilungListFilter("test-club", "DRAFT", false)?.where).toEqual({ status: { in: ["PUBLISHED", "ARCHIVED"] } });
});
