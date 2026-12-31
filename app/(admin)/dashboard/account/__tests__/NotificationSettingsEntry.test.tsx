// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import AccountPageClient from "../AccountPageClient";
import type { NotificationPreferenceDto } from "@/lib/notifications/preference-service";
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

const prefs: NotificationPreferenceDto[] = [
  { notificationType: "REQUIREMENT_CHANGED", inAppEnabled: true, emailEnabled: true, pushEnabled: false },
  { notificationType: "TARGET_ASSIGNED", inAppEnabled: true, emailEnabled: false, pushEnabled: false },
];
const props = { user: { id:"reader", email:"reader@example.test", firstName:"Synthetic", lastName:"Reader" },
  linkedPerson:null, tenantName:"Synthetic club", notificationPreferences:prefs, communicationPreferences:[] };
afterEach(cleanup);
it("shows notification preferences immediately for the direct inbox settings entry", () => {
  render(<AccountPageClient {...props} initialArea="Mitteilungen" />);
  expect(screen.getByRole("button", { name:"Mitteilungen" })).toHaveAttribute("aria-pressed","true");
  expect(screen.getByRole("region", { name:"Benachrichtigungen" })).toHaveAttribute("id","notification-preferences");
  expect(screen.getByRole("switch", { name:"In-App für Anforderung geändert" })).toBeVisible();
  expect(screen.getByRole("switch", { name:"E-Mail für Ziel zugewiesen" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button",{name:"Profil"}));
  expect(screen.queryByRole("region",{name:"Benachrichtigungen"})).toBeNull();
});
it("keeps the ordinary account entry on the profile by default", () => {
  render(<AccountPageClient {...props} />);
  expect(screen.getByRole("button",{name:"Profil"})).toHaveAttribute("aria-pressed","true");
  expect(screen.queryByRole("region",{name:"Benachrichtigungen"})).toBeNull();
});
