// @vitest-environment jsdom
import {afterEach,it,expect,vi} from "vitest";
import {render,screen,fireEvent,cleanup} from "@testing-library/react";
import {ConsentSelfContactReview} from "@/components/consent/ConsentSelfContactReview";
import {reviewConsentCampaignSelfContact} from "@/app/(admin)/dashboard/persons/consent-campaign-actions";
vi.mock("@/app/(admin)/dashboard/persons/consent-campaign-actions",()=>({reviewConsentCampaignSelfContact:vi.fn()}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
it("requires a reason and explicit reviewer confirmation before saving a canonical self contact",async()=>{
 const done=vi.fn();vi.mocked(reviewConsentCampaignSelfContact).mockResolvedValue({ok:true,reviewed:true,validUntil:"2026-12-22T12:00:00Z"});
 render(<ConsentSelfContactReview personId="adult" name="Synthetic Member" templateVersionId="policy" wordingHash={"a".repeat(64)} isSelf={false} onReviewed={done}/>);
 const button=screen.getByRole("button",{name:"Geprüften Selbstkontakt zuordnen",hidden:true});expect(button).toBeDisabled();
 fireEvent.click(screen.getByText("Selbstkontakt für eigenständig antwortende Person prüfen"));
 fireEvent.change(screen.getByLabelText("Prüfgrund für Synthetic Member"),{target:{value:"Personal contact and capacity reviewed"}});expect(button).toBeDisabled();
 fireEvent.click(screen.getByRole("switch"));fireEvent.click(button);
 await vi.waitFor(()=>expect(done).toHaveBeenCalledOnce());expect(reviewConsentCampaignSelfContact).toHaveBeenCalledWith(expect.objectContaining({personId:"adult",confirmed:true,revoke:false}));
});
