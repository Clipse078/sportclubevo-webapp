/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import DevelopmentDesk, { type Section } from "../DevelopmentDesk";

const sections: Section[] = [
  {id:"strategie",detail:"1 Strategie",content:<input aria-label="Entwurf" />},
  {id:"ziele",detail:"2 Ziele",content:<p>Ziel bearbeiten</p>},
  {id:"aufgaben",detail:"3 Aufgaben",content:<p>Aufgabenliste</p>},
];

describe("Vereinsentwicklung on one page",()=>{
  beforeEach(()=>{ Element.prototype.scrollIntoView = vi.fn(); });
  afterEach(()=>{ cleanup(); vi.restoreAllMocks(); });
  it("opens strategy and goals together, defers other panels and keeps drafts on collapse",async()=>{
    render(<DevelopmentDesk sections={sections}/>);
    const draft=screen.getByLabelText("Entwurf");
    fireEvent.change(draft,{target:{value:"Jugendförderung"}});
    expect(screen.getByText("Ziel bearbeiten")).toBeVisible();
    expect(screen.queryByText("Aufgabenliste")).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:/Strategien · 1 Strategie/}));
    expect(draft).not.toBeVisible();
    fireEvent.click(screen.getByRole("button",{name:"Aufgaben"}));
    await waitFor(()=>expect(screen.getByText("Aufgabenliste")).toBeVisible());
    fireEvent.click(screen.getByRole("button",{name:"Strategien"}));
    expect(screen.getByLabelText("Entwurf")).toHaveValue("Jugendförderung");
    expect(screen.getByText("Aufgabenliste")).toBeVisible();
  });
  it("opens the requested area and moves focus to its heading",async()=>{
    render(<DevelopmentDesk sections={sections} initial="aufgaben"/>);
    await waitFor(()=>expect(document.activeElement?.id).toBe("title-aufgaben"));
    expect(screen.queryByLabelText("Entwurf")).toBeNull();
  });
  it("can jump to the same area again from the phone picker",async()=>{
    render(<DevelopmentDesk sections={sections}/>);
    const picker = screen.getByRole("combobox");
    fireEvent.change(picker,{target:{value:"aufgaben"}});
    await waitFor(()=>expect(document.activeElement?.id).toBe("title-aufgaben"));
    expect(picker).toHaveValue("");
    expect(screen.getByText("Ziel bearbeiten")).toBeVisible();
  });
  it("ignores requests for missing sections",()=>{
    render(<DevelopmentDesk sections={sections.slice(2)} initial="strategie"/>);
    expect(screen.getByText("Aufgabenliste")).toBeVisible();
    expect(screen.queryByText("Strategien")).toBeNull();
  });
});
