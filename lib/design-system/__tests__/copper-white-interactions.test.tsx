// @vitest-environment jsdom
import { useRef, useState } from "react";
import { SceOverflowMenu, SceOverflowMenuItem } from "@/components/sce/actions/SceOverflowMenu";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SponsorOrganisationWorkspace } from "@/components/admin/sponsoring/SponsorOrganisationWorkspace";
import { PersonalDayAgenda } from "@/components/ui/dashboard/PersonalDayAgenda";
import messages from "@/messages/de.json";

vi.mock("next/navigation", () => ({ useRouter: () => ({refresh:vi.fn()}) }));
vi.mock("@/components/sce/navigation/IntentLink", () => ({
  default: ({href, children}: React.ComponentProps<"a">) => <a href={href}>{children}</a>,
}));

const request = vi.fn(() => { throw new Error("Unexpected network request"); });
beforeEach(() => {
  request.mockClear();
  vi.stubGlobal("fetch", request);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
  expect(request).not.toHaveBeenCalled();
});

function sponsor(canManage: boolean) {
  return <SponsorOrganisationWorkspace canManage={canManage} categories={[]}
    organisation={{
      id:"example", name:"Beispiel AG", logoUrl:null, category:null, categoryId:null,
      notes:null, status:"ACTIVE", contacts:[{
        id:"contact", firstName:"Alex", lastName:"Beispiel", email:null, phone:null,
        isActive:true, isPrimary:false,
      }],
    }}
    contracts={[{id:"sample", status:"DRAFT", startDate:"2026-12-21",
      endDate:null, cancellationNoticeDays:null, internalNotes:null}]} />;
}

it("opens the directory shortcut only for a manager and focuses the empty contact field", () => {
  window.history.replaceState(null, "", "#neuer-kontakt");
  const {unmount} = render(sponsor(false));
  expect(screen.queryByText("Neuer Kontakt")).toBeNull();
  expect(screen.queryByText("Neuer Vertrag")).toBeNull();
  expect(screen.queryByRole("button", {name:/Bearbeiten/})).toBeNull();
  unmount();
  render(sponsor(true));
  const field = screen.getByRole("textbox", {name:"Vorname"});
  expect(field.closest("details")?.open).toBe(true);
  expect(field).toHaveFocus();
  expect(field).toHaveValue("");
});

it("moves keyboard focus to the chosen editor and returns it on cancel", async () => {
  const user = userEvent.setup();
  render(sponsor(true));
  for (const [name,label,role] of [
    ["Bearbeiten: Kontakt Alex Beispiel", "Kontakt bearbeiten", "textbox"],
    ["Bearbeiten: Vertrag ab 2026-12-21", "Vertrag bearbeiten", "combobox"],
  ] as const) {
    const trigger = screen.getByRole("button", {name});
    trigger.focus();
    await user.keyboard("{Enter}");
    const editor = within(screen.getByRole("group", {name:label}));
    expect(editor.getAllByRole(role)[0]).toHaveFocus();
    editor.getByRole("button", {name:"Abbrechen"}).focus();
    await user.keyboard("{Enter}");
    expect(trigger).toHaveFocus();
    expect(screen.queryByRole("group", {name:label})).toBeNull();
  }
});

it("keeps today and the selected date distinct after keyboard navigation", async () => {
  const user = userEvent.setup();
  const days = Array.from({length:7}, (_,i) => ({
    key:"2026-12-"+(21+i), weekday:["Mo","Di","Mi","Do","Fr","Sa","So"][i]!, label:"Tag "+i,
  }));
  render(<NextIntlClientProvider locale="de" messages={messages} timeZone="Europe/Zurich">
    <PersonalDayAgenda days={days} groups={[]} timeLabelById={{}} />
  </NextIntlClientProvider>);
  const today = screen.getByRole("button", {name:"Tag 0 · 0"});
  today.focus();
  await user.tab();
  await user.keyboard("{Enter}");
  expect(today).toHaveAttribute("aria-current", "date");
  expect(today).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByRole("button",{name:"Tag 1 · 0"})).toHaveAttribute("aria-pressed","true");
  expect(screen.getByTestId("personal-programme-empty")).toBeVisible();
});

it("navigates overflow actions without activating them and restores focus on Escape", async () => {
  const action = vi.fn();
  function Row() {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLButtonElement>(null);
    return (
      <SceOverflowMenu open={open} onOpenChange={setOpen} anchorRef={ref}
        triggerLabel="Aktionen" triggerIcon="…" menuLabel="Vereinsaktionen">
        <SceOverflowMenuItem label="Ansehen" icon="A" onSelect={action} />
        <button type="button" role="menuitem" disabled>Gesperrt</button>
        <SceOverflowMenuItem label="Bearbeiten" icon="B" onSelect={action} />
      </SceOverflowMenu>
    );
  }
  const user = userEvent.setup();
  render(<Row />);
  const trigger = screen.getByRole("button", { name: "Aktionen" });
  trigger.focus();
  await user.keyboard("{ArrowUp}");
  const last = await screen.findByRole("menuitem", { name: "Bearbeiten" });
  const first = screen.getByRole("menuitem", { name: "Ansehen" });
  expect(document.activeElement).toBe(last);
  await user.keyboard("{ArrowDown}");
  expect(document.activeElement).toBe(first);
  await user.keyboard("{ArrowDown}");
  expect(document.activeElement).toBe(last);
  await user.keyboard("{Home}");
  expect(document.activeElement).toBe(first);
  await user.keyboard("{End}");
  expect(document.activeElement).toBe(last);
  await user.keyboard("{Escape}");
  expect(screen.queryByRole("menu")).toBeNull();
  expect(document.activeElement).toBe(trigger);
  expect(action).not.toHaveBeenCalled();
});
