import { describe, expect, it } from "vitest";
import { getDefaultNotificationPreferences } from "../defaults";

describe("notification defaults", () => {
  it("matches Aufgaben V1 defaults", () => {
    const defaults = getDefaultNotificationPreferences();
    expect(defaults.TASK_ASSIGNED).toEqual({
      inAppEnabled: true,
      emailEnabled: true,
      pushEnabled: false,
    });
    expect(defaults.TASK_MENTION).toEqual({
      inAppEnabled: true,
      emailEnabled: true,
      pushEnabled: false,
    });
    expect(defaults.TASK_COMMENT).toEqual({
      inAppEnabled: true,
      emailEnabled: true,
      pushEnabled: false,
    });
    expect(defaults.TASK_DEADLINE_CHANGED).toEqual({
      inAppEnabled: true,
      emailEnabled: false,
      pushEnabled: false,
    });
    expect(defaults.TEAM_ALERT_PUBLISHED.pushEnabled).toBe(true);
    expect(defaults.INTERNAL_COMMENT_MENTION).toEqual({
      inAppEnabled: true,
      emailEnabled: false,
      pushEnabled: false,
    });
  });
});
