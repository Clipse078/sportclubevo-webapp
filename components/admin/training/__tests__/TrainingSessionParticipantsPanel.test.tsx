/**
 * @vitest-environment jsdom
 */

import { NextIntlClientProvider } from "next-intl";
import { cleanup, fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import deMessages from "@/messages/de.json";
import { TrainingSessionParticipantsPanel } from "@/components/admin/training/TrainingSessionParticipantsPanel";
import type { TrainingSessionParticipantDto } from "@/lib/training/training-session-participants";

function renderPanel(participants: TrainingSessionParticipantDto[]) {
  return render(
    <NextIntlClientProvider locale="de" messages={deMessages}>
      <TrainingSessionParticipantsPanel participants={participants} />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => { vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("TrainingSessionParticipantsPanel — UX-03R2", () => {
  it("renders trainers and players with participation status when present", () => {
    renderPanel([
      {
        personId: "t1",
        displayName: "Michael Duijster",
        avatarUrl: null,
        role: "TRAINER",
        trainerRoleLabel: "Trainer",
      },
      {
        personId: "p1",
        displayName: "James Example",
        avatarUrl: null,
        role: "PLAYER",
        participationStatus: "YES",
      },
      {
        personId: "p2",
        displayName: "Luca Beispiel",
        avatarUrl: null,
        role: "PLAYER",
      },
    ]);

    expect(screen.getByText("Michael Duijster")).toBeInTheDocument();
    expect(screen.getByText("James Example")).toBeInTheDocument();
    expect(screen.getByText("Dabei")).toBeInTheDocument();
    expect(screen.queryByTestId("training-session-participant-status-yes")).toBeInTheDocument();
    expect(screen.queryByTestId("training-session-participant-status-open")).not.toBeInTheDocument();
  });

  it("discloses additional players via Alle anzeigen", () => {
    const players: TrainingSessionParticipantDto[] = Array.from({ length: 14 }, (_, index) => ({
      personId: `p-${index}`,
      displayName: `Spieler ${index}`,
      avatarUrl: null,
      role: "PLAYER" as const,
    }));

    renderPanel(players);

    expect(screen.queryByText("Spieler 13")).not.toBeInTheDocument();
    const search = screen.getByRole("searchbox");
    fireEvent.change(search, { target: { value: "spieler 13" } });
    expect(screen.getByText("Spieler 13")).toBeVisible();
    fireEvent.click(screen.getByText("Zurücksetzen"));
    expect(screen.queryByText("Spieler 13")).toBeNull();
    const toggle = screen.getByTestId("training-session-participants-show-all");
    fireEvent.click(toggle);
    expect(screen.getByText("Spieler 13")).toBeVisible();
    fireEvent.click(toggle);
    expect(screen.queryByText("Spieler 13")).toBeNull();
    fireEvent.click(toggle);
    expect(screen.getByText("Spieler 13")).toBeInTheDocument();
  });

  it("renders Freigeben for players when release context allows manage", () => {
    render(
      <NextIntlClientProvider locale="de" messages={deMessages}>
        <TrainingSessionParticipantsPanel
          participants={[
            {
              personId: "p1",
              displayName: "James Example",
              avatarUrl: null,
              role: "PLAYER",
              canPreviewPerson: true,
            },
          ]}
          releaseContext={{
            teamId: "team-1",
            teamSeasonId: "ts-1",
            trainingSessionId: "session-1",
            sessionLabel: "Training · Junioren B1",
            canManageRelease: true,
          }}
        />
      </NextIntlClientProvider>,
    );

    expect(screen.getByTestId("training-session-release-p1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Personenkarte für James Example" })).toBeInTheDocument();
  });

  it("P — roster is read-only (no edit controls)", () => {
    renderPanel([
      {
        personId: "p1",
        displayName: "James Example",
        avatarUrl: null,
        role: "PLAYER",
      },
    ]);

    expect(screen.queryByRole("button", { name: /bearbeiten/i })).not.toBeInTheDocument();
  });

  it("opens only current active person previews without adding profile or contact data", async () => {
    renderPanel([
      {personId:"active-player",displayName:"Synthetic Active Player",avatarUrl:null,role:"PLAYER",canPreviewPerson:true,participationStatus:"YES"},
      {personId:"inactive-player",displayName:"Synthetic Inactive Player",avatarUrl:null,role:"PLAYER",canPreviewPerson:false},
      {personId:"legacy-player",displayName:"Synthetic Legacy Player",avatarUrl:null,role:"PLAYER"},
      {personId:"active-trainer",displayName:"Synthetic Active Trainer",avatarUrl:null,role:"TRAINER",canPreviewPerson:true,trainerRoleLabel:"Training coach"},
    ]);
    expect(screen.queryByRole("button",{name:"Personenkarte für Synthetic Inactive Player"})).toBeNull();
    expect(screen.queryByRole("button",{name:"Personenkarte für Synthetic Legacy Player"})).toBeNull();
    expect(screen.getByText("Synthetic Inactive Player")).toBeVisible();
    const player=screen.getByRole("button",{name:"Personenkarte für Synthetic Active Player"});
    fireEvent.click(player);
    const card=await screen.findByRole("dialog",{name:"Synthetic Active Player"},{timeout:5000});
    expect(within(card).getByText("Dabei")).toBeVisible();
    expect(within(card).queryByRole("link")).toBeNull();
    expect(card).not.toHaveTextContent(/E-Mail|Telefon|Geburtsdatum/);
    const trainer=screen.getByRole("button",{name:"Personenkarte für Synthetic Active Trainer"});
    fireEvent.click(trainer);
    const trainerCard=await screen.findByRole("dialog",{name:"Synthetic Active Trainer"},{timeout:5000});
    expect(within(trainerCard).getByText("Training coach")).toBeVisible();
    await waitFor(()=>expect(screen.queryByRole("dialog",{name:"Synthetic Active Player"})).toBeNull());
    fireEvent.keyDown(document,{key:"Escape"});
    await waitFor(()=>expect(screen.queryByRole("dialog",{name:"Synthetic Active Trainer"})).toBeNull());
  },10000);
});
