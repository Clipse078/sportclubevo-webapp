/** @vitest-environment jsdom */
import {act,cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
const mocks=vi.hoisted(()=>({context:vi.fn(),review:vi.fn()}));
vi.mock("../family-offer-actions",()=>({familyOfferReviewContext:mocks.context,previewCombinedFamilyOffers:mocks.review}));
vi.mock("@/components/shared/PersonAvatar",()=>({PersonAvatar:()=>null}));
import {FamilyOfferReviewPanel} from "../FamilyOfferReviewPanel";

const version="2027-01-01T00:00:00.000Z",season="2026-27";
const members=[{key:"member:a",tariff:"Junior",role:"discount" as const},{key:"member:b",tariff:"Junior",role:"discount" as const}];
const quote={ok:true,value:{kind:"STAFF_REHEARSAL_ONLY",canIssue:false,season,tariffUpdatedAt:version,
  quote:{grossMinor:70000,savingsMinor:6000,totalMinor:64000,applied:[],rows:[]},groups:[{key:"combined",items:[{name:"Fixture A"},{name:"Fixture B"}],amountMinor:64000,blocked:false}]}};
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
