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
const quote={ok:true,value:{kind:"STAFF_REHEARSAL_ONLY",canIssue:false,priorContributionFound:false,season,tariffUpdatedAt:version,
  quote:{grossMinor:70000,savingsMinor:6000,totalMinor:64000,applied:[],rows},groups:[{key:"combined",items:rows,amountMinor:64000,blocked:false}]}};
beforeEach(()=>{vi.resetAllMocks();mocks.context.mockResolvedValue({ok:true,season,tariffUpdatedAt:version});mocks.review.mockResolvedValue(quote);});
afterEach(cleanup);
describe("combined family offer review panel",()=>{
  it("opens offline without reading a tariff or submitting a quote",async()=>{
    const online=vi.spyOn(navigator,"onLine","get").mockReturnValue(false);
    try{
      render(<FamilyOfferReviewPanel tenantId="club-a" seasonLabel="2026/27" members={members}/>);
      expect(await screen.findByText(/Keine Verbindung/)).toBeInTheDocument();
      expect(mocks.context).not.toHaveBeenCalled();
      expect(mocks.review).not.toHaveBeenCalled();
    }finally{online.mockRestore();}
  });
  it("clears a priced comparison offline and rechecks permissions before resuming",async()=>{
    render(<FamilyOfferReviewPanel tenantId="club-a" seasonLabel="2026/27" members={members}/>);
    const calculate=screen.getByRole("button",{name:"Angebote berechnen"});
    await waitFor(()=>expect(calculate).toBeEnabled());
    fireEvent.click(calculate);
    await screen.findByText("Gesamtbetrag");
    fireEvent(window,new Event("offline"));
    expect(screen.queryByText("Gesamtbetrag")).toBeNull();
    expect(document.body).not.toHaveTextContent("Fixture A");
    mocks.context.mockResolvedValueOnce({ok:false,error:"Zugriff entzogen"});
    fireEvent(window,new Event("online"));
    await screen.findByText("Zugriff entzogen");
    expect(mocks.context).toHaveBeenCalledTimes(2);
    expect(mocks.review).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("Gesamtbetrag")).toBeNull();
  });
  it("keeps a late quote out of a restored page even when tariff and selection match",async()=>{
    let resolve!:(value:typeof quote)=>void;
    mocks.review.mockReturnValueOnce(new Promise<typeof quote>(done=>{resolve=done;}));
    render(<FamilyOfferReviewPanel tenantId="club-a" seasonLabel="2026/27" members={members}/>);
    const calculate=screen.getByRole("button",{name:"Angebote berechnen"});
    await waitFor(()=>expect(calculate).toBeEnabled());
    fireEvent.click(calculate);
    fireEvent(window,new PageTransitionEvent("pageshow",{persisted:true}));
    await waitFor(()=>expect(mocks.context).toHaveBeenCalledTimes(2));
    await act(async()=>{resolve(quote);});
    expect(screen.queryByText("Gesamtbetrag")).toBeNull();
    expect(screen.getByRole("button",{name:"Angebote berechnen"})).toBeEnabled();
    expect(mocks.review).toHaveBeenCalledOnce();
  });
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

describe("CW01 local review",()=>{
  const name="Beträge und Aufteilung geprüft";
  async function comparison(selection=members){
    render(<FamilyOfferReviewPanel tenantId="club-a" seasonLabel="2026/27" members={selection}/>);
    const calculate=screen.getByRole("button",{name:"Angebote berechnen"});
    await waitFor(()=>expect(calculate).toBeEnabled());
    fireEvent.click(calculate);
    return screen.findByRole("switch",{name});
  }
  it("keeps review local and clears it even when a split is undone",async()=>{
    const toggle=await comparison();
    expect(toggle).toHaveAttribute("aria-checked","false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-checked","true");
    const second=screen.getByRole("combobox",{name:/Fixture B/});
    for(const value of ["2","1"]) {
      fireEvent.change(second,{target:{value}});
      expect(toggle).toHaveAttribute("aria-checked","false");
    }
    expect(mocks.review).toHaveBeenCalledOnce();
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole("button",{name:"Angebote berechnen"}));
    expect(await screen.findByRole("switch",{name})).toHaveAttribute("aria-checked","false");
    expect(mocks.review.mock.calls[1]).toEqual(mocks.review.mock.calls[0]);
  });
  it("drops the review on a discount edit and on connection loss",async()=>{
    const toggle=await comparison();
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole("switch",{name:"Familienobergrenze"}));
    expect(screen.queryByRole("switch",{name})).toBeNull();
    fireEvent.click(screen.getByRole("button",{name:"Angebote berechnen"}));
    const next=await screen.findByRole("switch",{name});
    expect(next).toHaveAttribute("aria-checked","false");
    fireEvent.click(next);
    fireEvent(window,new Event("offline"));
    expect(screen.queryByRole("switch",{name})).toBeNull();
  });
  it("keeps review disabled while there is a prior contribution warning",async()=>{
    mocks.review.mockResolvedValueOnce({...quote,value:{...quote.value,priorContributionFound:true}});
    const toggle=await comparison();
    fireEvent.change(screen.getByRole("combobox",{name:/Fixture B/}),{target:{value:"2"}});
    expect(toggle).toBeDisabled();
    expect(toggle).toHaveAccessibleDescription(/bestehende Beitragsrechnung/);
  });
  it("requires a valid split before review and drops review when a limit is exceeded again",async()=>{
    const six=Array.from({length:6},(_,i)=>({...rows[0],key:"member:"+i,name:"Junior "+i}));
    mocks.review.mockResolvedValueOnce({...quote,value:{...quote.value,
      quote:{...quote.value.quote,rows:six,grossMinor:210000,totalMinor:210000,savingsMinor:0},
      groups:[{key:"combined",items:six,amountMinor:210000,blocked:true}]}});
    const toggle=await comparison(six.map(({key,tariff,role})=>({key,tariff,role})));
    expect(toggle).toBeDisabled();
    const last=screen.getByRole("combobox",{name:/Junior 5/});
    fireEvent.change(last,{target:{value:"2"}});
    expect(toggle).toBeEnabled();
    fireEvent.click(toggle);
    fireEvent.change(last,{target:{value:"1"}});
    expect(toggle).toBeDisabled();
    expect(toggle).toHaveAttribute("aria-checked","false");
  });
});

it.each([
  {key:"member:other"},{tariff:"Changed"},{role:"normal"},{key:"member:a"},
])("withholds a mismatched priced selection before displaying member details %o",async change=>{
  const altered=[rows[0],{...rows[1],...change,name:"Unexpected member"}];
  mocks.review.mockResolvedValueOnce({...quote,value:{...quote.value,
    quote:{...quote.value.quote,rows:altered},groups:[{...quote.value.groups[0],items:altered}]}});
  render(<FamilyOfferReviewPanel tenantId="club-a" seasonLabel="2026/27" members={members}/>);
  const calculate=screen.getByRole("button",{name:"Angebote berechnen"});
  await waitFor(()=>expect(calculate).toBeEnabled());
  fireEvent.click(calculate);
  await waitFor(()=>expect(calculate).toBeEnabled());
  expect(document.body).not.toHaveTextContent("Unexpected member");
  expect(screen.queryByText("Gesamtbetrag")).toBeNull();
  expect(screen.getByRole("alert")).toHaveTextContent(/neu berechnen/);
});

it.each([6000,0])("distinguishes tied savings from a step with nothing applied (%i)",async amountMinor=>{
  const applied=[{stepId:"sibling",selectedOfferId:amountMinor?"sibling-fixed":null,amountMinor,
    alternatives:["sibling-fixed","sibling-percent"].map(offerId=>({offerId,amountMinor}))}];
  const priced=rows.map((row,i)=>({...row,totalMinor:row.duesMinor-(i?amountMinor:0),
    remainingDuesMinor:row.duesMinor-(i?amountMinor:0)}));
  mocks.review.mockResolvedValueOnce({...quote,value:{...quote.value,
    quote:{...quote.value.quote,applied,rows:priced,savingsMinor:amountMinor,totalMinor:70000-amountMinor},
    groups:[{key:"combined",items:priced,amountMinor:70000-amountMinor,blocked:false}]}});
  render(<FamilyOfferReviewPanel tenantId="club-a" seasonLabel="2026/27" members={members}/>);
  const calculate=screen.getByRole("button",{name:"Angebote berechnen"});
  await waitFor(()=>expect(calculate).toBeEnabled());
  fireEvent.click(calculate);
  await screen.findByText("Gesamtbetrag");
  if(amountMinor){
    expect(screen.getByText(/Gleiche Ersparnis/)).toHaveTextContent(/Angebots-ID/);
    expect(screen.getByText("Angerechnet").parentElement).toHaveTextContent("60.00");
    expect(screen.getAllByText(/· Gewählt/)).toHaveLength(1);
  }else{
    expect(screen.queryByText(/Gleiche Ersparnis/)).toBeNull();
    expect(screen.queryByText(/· Gewählt/)).toBeNull();
    expect(screen.getByText(/Keine weitere Ersparnis/)).toBeInTheDocument();
  }
});

it("explains the two non-discount roles even if pricing reorders the members",async()=>{
  const selection=[{...members[0],role:"normal" as const},{...members[1],role:"count" as const}];
  const priced=rows.map((row,i)=>({...row,...selection[i],rank:i?1:null,totalMinor:35000,remainingDuesMinor:35000})).reverse();
  mocks.review.mockResolvedValueOnce({...quote,value:{...quote.value,
    quote:{...quote.value.quote,rows:priced,savingsMinor:0,totalMinor:70000},
    groups:[{key:"combined",items:priced,amountMinor:70000,blocked:false}]}});
  render(<FamilyOfferReviewPanel tenantId="club-a" seasonLabel="2026/27" members={selection}/>);
  const calculate=screen.getByRole("button",{name:"Angebote berechnen"});
  await waitFor(()=>expect(calculate).toBeEnabled());
  fireEvent.click(calculate);
  expect((await screen.findByText("Fixture A")).parentElement).toHaveTextContent(/Ausserhalb der Rangfolge/);
  expect(screen.getByText("Fixture B").parentElement).toHaveTextContent(/Zählt für Rangfolge und Obergrenze/);
});
