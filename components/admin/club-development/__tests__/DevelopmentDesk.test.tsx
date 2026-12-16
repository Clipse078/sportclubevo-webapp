/** @vitest-environment jsdom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import DevelopmentDesk, { type Section } from "../DevelopmentDesk";

const sections: Section[] = [
  {id:"strategie",detail:"1 Strategie",content:<input aria-label="Entwurf" />},
  {id:"ziele",detail:"2 Ziele",content:<p>Ziel bearbeiten</p>},
  {id:"aufgaben",detail:"3 Aufgaben",content:<p>Aufgabenliste</p>},
  {id:"vorhaben",detail:"1 Aufgabe",content:<p>Priorisierte Aufgaben</p>},
  {id:"umsetzungsphasen",detail:"1 Phase",content:<input aria-label="Phase suchen" />},
];
function click(name:string) {
  fireEvent.click(screen.getByRole("button",{name}));
}
describe("Vereinsentwicklung in three views",()=>{
  beforeEach(()=>{
    Element.prototype.scrollIntoView = vi.fn();
    window.history.replaceState(null,"","/vereinsleitung/club-entwicklung?orgEinheit=abc");
  });
  afterEach(()=>{ cleanup(); vi.restoreAllMocks(); });
  it("starts with goals and preserves the strategy draft when switching views",()=>{
    render(<DevelopmentDesk sections={sections}/>);
    expect(screen.getByText("Ziel bearbeiten")).toBeVisible();
    expect(screen.queryByText("Aufgabenliste")).toBeNull();
    expect(screen.queryByLabelText("Entwurf")).toBeNull();
    click("Strategien");
    const draft=screen.getByLabelText("Entwurf");
    fireEvent.change(draft,{target:{value:"Jugendförderung"}});
    click("Backlog");
    expect(draft).not.toBeVisible();
    expect(screen.getByRole("button",{name:"Prioritäten"})).toHaveAttribute("aria-pressed","true");
    expect(screen.getByText("Priorisierte Aufgaben")).toBeVisible();
    click("Aufgaben");
    expect(screen.getByText("Aufgabenliste")).toBeVisible();
    expect(screen.getByText("Priorisierte Aufgaben")).not.toBeVisible();
    click("Strategie & Ziele");
    click("Strategien");
    expect(screen.getByLabelText("Entwurf")).toHaveValue("Jugendförderung");
    expect(screen.getByText("Aufgabenliste")).not.toBeVisible();
  });
  it("opens the requested area and moves focus to its heading",async()=>{
    render(<DevelopmentDesk sections={sections} initial="aufgaben"/>);
    await waitFor(()=>expect(document.activeElement?.id).toBe("title-aufgaben"));
    expect(screen.queryByLabelText("Entwurf")).toBeNull();
  });
  it("retains organisation scope and restores prior views from history",async()=>{
    render(<DevelopmentDesk sections={sections}/>);
    click("Phasen");
    expect(location.search).toBe("?orgEinheit=abc&ansicht=umsetzungsphasen");
    const search=screen.getByLabelText("Phase suchen");
    fireEvent.change(search,{target:{value:"Sommer"}});
    click("Backlog");
    window.history.back();
    await waitFor(()=>expect(search).toBeVisible());
    expect(search).toHaveValue("Sommer");
  });
  it("omits inaccessible areas and ignores requests for them",()=>{
    render(<DevelopmentDesk sections={sections.slice(2,3)} initial="strategie"/>);
    expect(screen.getByText("Aufgabenliste")).toBeVisible();
    expect(screen.queryByText("Strategien")).toBeNull();
    expect(screen.queryByText("Phasen")).toBeNull();
    expect(screen.queryByText("Backlog")).toBeNull();
  });
});
