// @vitest-environment jsdom
import {afterEach,it,expect,vi} from "vitest";
import {render,screen,fireEvent,cleanup} from "@testing-library/react";
import {ConsentFormPreview} from "@/components/consent/ConsentFormPreview";
afterEach(()=>{cleanup();vi.unstubAllGlobals();});
it("marks the preview synthetic and switches access and withdrawal states without real identities",()=>{
 render(<ConsentFormPreview/>);expect(screen.getByText(/Keine Speicherung und kein E-Mail-Versand/)).toBeTruthy();
 fireEvent.change(screen.getByRole("combobox",{name:"Vorschauzustände"}),{target:{value:(screen.getByRole("option",{name:"Berechtigung offen"}) as HTMLOptionElement).value}});expect(screen.getByText("Berechtigung bestätigen")).toBeTruthy();expect(screen.queryByText("Sam Beispiel")).toBeNull();
 fireEvent.change(screen.getByRole("combobox",{name:"Vorschauzustände"}),{target:{value:(screen.getByRole("option",{name:"Widerruf"}) as HTMLOptionElement).value}});expect(screen.getAllByRole("radio",{name:"Unverändert lassen",exact:true})).toHaveLength(1);
 fireEvent.change(screen.getByRole("combobox",{name:"Vorschauzustände"}),{target:{value:(screen.getByRole("option",{name:"Abgelaufen"}) as HTMLOptionElement).value}});expect(screen.getByText("Freigabelink nicht verfügbar")).toBeTruthy();
});
it("simulated saving never calls a business API or sends mail",async()=>{
 const fetch=vi.fn();vi.stubGlobal("fetch",fetch);render(<ConsentFormPreview/>);
 for(const radio of screen.getAllByRole("radio",{name:"Nein, ich stimme nicht zu.",exact:true}))fireEvent.click(radio);
 fireEvent.click(screen.getByRole("button",{name:"Auswahl prüfen",exact:true}));
 fireEvent.click(screen.getByRole("button",{name:"Entscheidungen speichern",exact:true}));
 await screen.findByText("In dieser Vorschau wurden keine Daten gespeichert.");expect(screen.getByText("Abgabe simuliert")).toBeTruthy();expect(fetch).not.toHaveBeenCalled();
});
