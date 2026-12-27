// @vitest-environment jsdom
import {afterEach,describe,it,expect,vi} from "vitest";
import {render,screen,fireEvent,cleanup} from "@testing-library/react";
import {ConsentAuthorityReviewList} from "@/components/consent/ConsentAuthorityReviewList";
import {readPersonConsentReviews,decidePersonConsentReview} from "@/app/(admin)/dashboard/persons/consent-review-actions";
vi.mock("next/navigation",()=>({useRouter:()=>({refresh:vi.fn()})}));
vi.mock("@/app/(admin)/dashboard/persons/consent-review-actions",()=>({readPersonConsentReviews:vi.fn(),readPersonConsentRecipientPlan:vi.fn(),decidePersonConsentReview:vi.fn()}));
const data={ok:true as const,more:false,items:[{id:"declaration",createdAt:"2026-12-15T12:00:00Z",name:"Synthetic Guardian",selfReview:false,reasons:["NAME_REVIEW"],answer:{signedName:"Synthetic Signed Name",basis:"GUARDIAN" as const,authorityConfirmed:true,intentConfirmed:true,knownObjection:"NO" as const},expectedSequence:0}]};
afterEach(()=>{cleanup();vi.clearAllMocks();});
describe("private review client",()=>{
 it("clears private details and does not display an empty queue when access was denied",async()=>{
  vi.mocked(readPersonConsentReviews).mockResolvedValueOnce({ok:false}).mockResolvedValueOnce(data);
  render(<ConsentAuthorityReviewList personId="subject" initial={data}/>);
  const refresh=()=>fireEvent.click(screen.getByRole("button",{name:"Aktualisieren"}));
  expect(screen.getByText("Synthetic Guardian")).toBeInTheDocument();
  refresh();await screen.findByRole("alert");
  expect(screen.queryByText("Synthetic Guardian")).not.toBeInTheDocument();
  expect(screen.queryByText("Synthetic Signed Name")).not.toBeInTheDocument();
  expect(screen.queryByText(/Keine offenen Berechtigungsprüfungen/)).not.toBeInTheDocument();
  refresh();await screen.findByText("Synthetic Guardian");
 });
 it("does not keep the previous subject's declarations on navigation",()=>{
  const {rerender}=render(<ConsentAuthorityReviewList personId="subject" initial={data}/>);
  rerender(<ConsentAuthorityReviewList personId="other" initial={{ok:true,items:[],more:false}}/>);
  expect(screen.queryByText("Synthetic Guardian")).not.toBeInTheDocument();
  expect(screen.getByText(/Keine offenen Berechtigungsprüfungen/)).toBeInTheDocument();
 });
 it("requires a fresh review after a rejected decision request",async()=>{
  vi.mocked(decidePersonConsentReview).mockResolvedValue({ok:false});
  vi.mocked(readPersonConsentReviews).mockResolvedValue({ok:false});
  render(<ConsentAuthorityReviewList personId="subject" initial={data}/>);
  fireEvent.change(screen.getByRole("textbox",{name:"Begründung"}),{target:{value:"Synthetic reason"}});
  fireEvent.click(screen.getByRole("button",{name:"Berechtigung ablehnen"}));
  await screen.findByText(/Bitte Berechtigungen prüfen/);
  expect(screen.queryByText("Synthetic Guardian")).not.toBeInTheDocument();
  expect(screen.queryByText("Synthetic Signed Name")).not.toBeInTheDocument();
 });
});
