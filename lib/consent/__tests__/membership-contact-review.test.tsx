// @vitest-environment jsdom
import {it,expect} from "vitest";
import {render,screen,fireEvent} from "@testing-library/react";
import {MembershipContactReview} from "@/components/consent/MembershipContactReview";
it("searches imported and existing members and resets paging on contact filters",()=>{
 const entries=Array.from({length:26},(_,i)=>({id:String(i),name:"Person "+i,review:i===25,group:i===25?"Elternkontakt prüfen":"Eigene E-Mail vorhanden"}));
 render(<MembershipContactReview entries={entries}/>);
 expect(screen.getAllByRole("link")).toHaveLength(25);
 fireEvent.click(screen.getByRole("button",{name:"Weiter"}));
 expect(screen.getByText("Person 25")).toBeTruthy();
 fireEvent.change(screen.getByLabelText("Kontaktstatus"),{target:{value:"Elternkontakt prüfen"}});
 expect(screen.getByText(/1 Treffer/)).toBeTruthy();
 fireEvent.change(screen.getByLabelText("Mitglied suchen"),{target:{value:"absent"}});
 expect(screen.queryAllByRole("link")).toHaveLength(0);
});

it("excludes recognised CSV contacts from the manual review filter",()=>{
 render(<MembershipContactReview entries={[{id:"1",name:"CSV Candidate",group:"CSV-Elternkontakt · Zuordnung offen",review:false},{id:"2",name:"Exception",group:"Elternkontakt prüfen",review:true}]}/>);
 fireEvent.change(screen.getByLabelText("Kontaktstatus"),{target:{value:"review"}});
 expect(screen.getByText("Exception")).toBeTruthy();
 expect(screen.queryByText("CSV Candidate")).toBeNull();
});
