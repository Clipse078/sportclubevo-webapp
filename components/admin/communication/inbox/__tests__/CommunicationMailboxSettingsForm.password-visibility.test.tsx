// @vitest-environment jsdom
import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import CommunicationMailboxSettingsForm from "@/components/admin/communication/inbox/CommunicationMailboxSettingsForm";

describe("Legacy mailbox connections are read-only", () => {
  it("shows existing connection state without a password, linking or test action", () => {
    render(<CommunicationMailboxSettingsForm initialMailboxes={[{
      id: "mb-1", displayName: "Club", emailAddress: "club@example.com",
      status: "ACTIVE", hasCredential: true, lastSyncSuccessAt: null, lastSyncErrorMessage: null,
    }]} />);
    expect(screen.getByText("Club · club@example.com")).toBeInTheDocument();
    expect(screen.getByText(/Zugangsdaten hinterlegt/)).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByTestId("mailbox-credential-input")).not.toBeInTheDocument();
  });
  it("describes the empty state without asking a user to link personal email", () => {
    render(<CommunicationMailboxSettingsForm initialMailboxes={[]} />);
    expect(screen.getByText("Keine bestehenden Postfachverbindungen.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Postfach speichern/ })).not.toBeInTheDocument();
  });
});
