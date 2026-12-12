// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import NotificationPreferencesSection from "../../notifications/NotificationPreferencesSection";
import { EmailAttachmentComposer } from "../EmailAttachmentComposer";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("keeps saved choices after failed saves and searches translated event names", async () => {
  const request = vi.fn().mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: false })
    .mockRejectedValueOnce(new Error("offline"));
  vi.stubGlobal("fetch", request);
  render(<NotificationPreferencesSection initialPreferences={[
    { notificationType: "TEAM_POLL_PUBLISHED", inAppEnabled: true, emailEnabled: false, pushEnabled: true },
    { notificationType: "TASK_ASSIGNED", inAppEnabled: true, emailEnabled: false, pushEnabled: false },
  ]} />);
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "umfrage" } });
  expect(screen.queryByText("Neue Aufgabe")).toBeNull();
  const email = screen.getByRole("switch", { name: "E-Mail für Teamumfrage" });
  fireEvent.click(email);
  await screen.findByText(/einstellungen gespeichert/);
  for (const count of [2, 3]) {
    fireEvent.click(email);
    await waitFor(() => {
      expect(request).toHaveBeenCalledTimes(count);
      expect(email).toBeEnabled();
      expect(email).toBeChecked();
      expect(screen.getByRole("status")).toHaveTextContent("nicht gespeichert");
    });
  }
});

it("passes all dropped attachments to the picker once and respects disabled state", () => {
  const props = { attachments: [], error: null, onRemove: vi.fn(), onAddFiles: vi.fn() };
  const { rerender } = render(<EmailAttachmentComposer {...props} disabled={false} />);
  const files = ["a.pdf", "b.pdf"].map(name => new File(["pdf"], name));
  const button = screen.getByRole("button", { name: "Datei hinzufügen" });
  fireEvent.drop(button, { dataTransfer: { files } });
  expect(props.onAddFiles).toHaveBeenCalledWith(files);
  rerender(<EmailAttachmentComposer {...props} disabled />);
  fireEvent.drop(button, { dataTransfer: { files } });
  expect(props.onAddFiles).toHaveBeenCalledTimes(1);
});
