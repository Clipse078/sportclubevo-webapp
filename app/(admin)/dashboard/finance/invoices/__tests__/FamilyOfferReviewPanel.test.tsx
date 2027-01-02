/** @vitest-environment jsdom */
import {act,cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
const mocks=vi.hoisted(()=>({context:vi.fn(),review:vi.fn()}));
vi.mock("../family-offer-actions",()=>({familyOfferReviewContext:mocks.context,previewCombinedFamilyOffers:mocks.review}));
vi.mock("@/components/shared/PersonAvatar",()=>({PersonAvatar:()=>null}));
import {FamilyOfferReviewPanel} from "../FamilyOfferReviewPanel";

const version="2027-01-01T00:00:00.000Z",season="2026-27";
const members=[{key:"member:a",tariff:"Junior",role:"discount" as const},{key:"member:b",tariff:"Junior",role:"discount" as const}];
const rows=members.map((member,i)=>({...member,name:i?"Fixture B":"Fixture A",rank:i+1,duesMinor:35000,
  excludedMinor:0,totalMinor:i?29000:35000,remainingDuesMinor:i?29000:35000,reductions:[],excluded:[]}));
const quote={ok:true,value:{kind:"STAFF_REHEARSAL_ONLY",canIssue:false,season,tariffUpdatedAt:version,
  quote:{grossMinor:70000,savingsMinor:6000,totalMinor:64000,applied:[],rows},groups:[{key:"combined",items:rows,amountMinor:64000,blocked:false}]}};
beforeEach(()=>{vi.resetAllMocks();mocks.context.mockResolvedValue({ok:true,season,tariffUpdatedAt:version});mocks.review.mockResolvedValue(quote);});
afterEach(cleanup);
describe("combined family offer review panel",()=>{
  it("starts with accessible switches off and requests one read-only comparison",async()=>{
    render(<FamilyOfferReviewPanel tenantId="club-a" seasonLabel="2026/27" members={members}/>);
    const calculate=screen.getByRole("button",{name:"Angebote berechnen"});
    await waitFor(()=>expect(calculate).toBeEnabled());
    const toggle=screen.getByRole("switch",{name:"Prozentualer Geschwisterrabatt"});
    expect(toggle).toHaveAttribute("aria-checked","false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-checked","true");
    fireEvent.click(calculate);
    await screen.findByText("Gesamtbetrag");
    expect(mocks.review).toHaveBeenCalledOnce();
    expect(mocks.review).toHaveBeenCalledWith("club-a",expect.objectContaining({season,expectedTariffUpdatedAt:version,members}));
    expect(screen.queryByRole("button",{name:/Rechnung.*erstellen/i})).not.toBeInTheDocument();
    expect(screen.queryByRole("button",{name:/speichern/i})).not.toBeInTheDocument();
  });
  it("does not display results returned for a previous member selection",async()=>{
    let resolve!:(value:unknown)=>void;
    mocks.review.mockReturnValueOnce(new Promise(r=>{resolve=r;}));
    const {rerender}=render(<FamilyOfferReviewPanel tenantId="club-a" seasonLabel="2026/27" members={members}/>);
    const calculate=screen.getByRole("button",{name:"Angebote berechnen"});
    await waitFor(()=>expect(calculate).toBeEnabled());
    fireEvent.click(calculate);
    rerender(<FamilyOfferReviewPanel tenantId="club-a" seasonLabel="2026/27" members={members.slice(0,1)}/>);
    await act(async()=>{resolve(quote);});
    expect(screen.queryByText("Gesamtbetrag")).not.toBeInTheDocument();
    await waitFor(()=>expect(screen.getByRole("button",{name:"Angebote berechnen"})).toBeEnabled());
  });
  it("regroups a priced household without new requests and discards the split on recalculation",async()=>{
    render(<FamilyOfferReviewPanel tenantId="club-a" seasonLabel="2026/27" members={members}/>);
    const calculate=screen.getByRole("button",{name:"Angebote berechnen"});
    await waitFor(()=>expect(calculate).toBeEnabled());
    fireEvent.click(calculate);
    const second=await screen.findByRole("combobox",{name:/Fixture B/});
    fireEvent.change(second,{target:{value:"2"}});
    expect(screen.getByText("Rechnung 2 · 1 Mitglied").parentElement).toHaveTextContent("290.00");
    expect(screen.getByText("Rechnung 1 · 1 Mitglied").parentElement).toHaveTextContent("350.00");
    expect(screen.getByText("Gesamtbetrag").parentElement).toHaveTextContent("640.00");
    fireEvent.change(screen.getByRole("combobox",{name:/Fixture A/}),{target:{value:"2"}});
    expect(screen.getByText("Rechnung 2 · 2 Mitglieder").parentElement).toHaveTextContent("640.00");
    expect(screen.queryByText(/Rechnung 1 ·/)).toBeNull();
    expect(mocks.review).toHaveBeenCalledOnce();
    fireEvent.click(calculate);
    expect(await screen.findByRole("combobox",{name:/Fixture B/})).toHaveValue("1");
  });
  it("keeps a single prior contribution warning through regrouping and removes it on edits",async()=>{
    mocks.review.mockResolvedValueOnce({...quote,value:{...quote.value,priorContributionFound:true}});
    render(<FamilyOfferReviewPanel tenantId="club-a" seasonLabel="2026/27" members={members}/>);
    const calculate=screen.getByRole("button",{name:"Angebote berechnen"});
    await waitFor(()=>expect(calculate).toBeEnabled());
    fireEvent.click(calculate);
    expect(await screen.findByRole("alert")).toHaveTextContent("Beitragsrechnung");
    fireEvent.change(screen.getByRole("combobox",{name:/Fixture B/}),{target:{value:"2"}});
    expect(screen.getByRole("alert")).not.toHaveTextContent(/Fixture/);
    expect(screen.getByText("Gesamtbetrag").parentElement).toHaveTextContent("640.00");
    fireEvent.click(screen.getByRole("switch",{name:"Fester Geschwisterrabatt"}));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(mocks.review).toHaveBeenCalledOnce();
  });

  it("holds incomplete groups instead of displaying a partial bill",async()=>{
    mocks.review.mockResolvedValueOnce({...quote,value:{...quote.value,groups:[{key:"only",items:rows.slice(0,1)}]}});
    render(<FamilyOfferReviewPanel tenantId="club-a" seasonLabel="2026/27" members={members}/>);
    const calculate=screen.getByRole("button",{name:"Angebote berechnen"});
    await waitFor(()=>expect(calculate).toBeEnabled());
    fireEvent.click(calculate);
    expect(await screen.findByRole("alert")).toHaveTextContent("Aufteilung nicht verfügbar");
    expect(screen.queryByText(/Rechnung 1 ·/)).toBeNull();
  });
  it("renders no calculate result or issue action after context denial",async()=>{
    mocks.context.mockResolvedValueOnce({ok:false,error:"Kein Zugriff"});
    render(<FamilyOfferReviewPanel tenantId="club-a" seasonLabel="2026/27" members={members}/>);
    await screen.findByText("Kein Zugriff");
    expect(screen.getByRole("button",{name:"Angebote berechnen"})).toBeDisabled();
    expect(mocks.review).not.toHaveBeenCalled();
  });
  it("invalidates a comparison on editing and resets on a tenant change", async()=>{
    const {rerender}=render(<FamilyOfferReviewPanel tenantId="club-a" seasonLabel="2026/27" members={members}/>);
    const calculate=screen.getByRole("button",{name:"Angebote berechnen"});
    await waitFor(()=>expect(calculate).toBeEnabled());
    fireEvent.click(calculate);
    await screen.findByText("Gesamtbetrag");
    fireEvent.click(screen.getByRole("switch",{name:"Fester Geschwisterrabatt"}));
    expect(screen.queryByText("Gesamtbetrag")).not.toBeInTheDocument();
    rerender(<FamilyOfferReviewPanel tenantId="club-b" seasonLabel="2026/27" members={members}/>);
    expect(screen.getByRole("button",{name:"Angebote berechnen"})).toBeDisabled();
    await waitFor(()=>expect(screen.getByRole("switch",{name:"Fester Geschwisterrabatt"})).toHaveAttribute("aria-checked","false"));
  });
});
