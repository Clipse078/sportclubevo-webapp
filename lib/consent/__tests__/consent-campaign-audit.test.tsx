// @vitest-environment jsdom
import {afterEach,it,expect,vi} from "vitest";
import {render,screen,fireEvent,cleanup} from "@testing-library/react";
import {ConsentCampaignAuditHistory} from "@/components/consent/ConsentCampaignAuditHistory";
import {readConsentCampaignAudit} from "@/app/(admin)/dashboard/persons/consent-campaign-actions";
vi.mock("@/app/(admin)/dashboard/persons/consent-campaign-actions",()=>({readConsentCampaignAudit:vi.fn()}));
afterEach(()=>{cleanup();vi.clearAllMocks();});
it("loads audit history only on request and displays the recorded reviewer and expiry",async()=>{
 vi.mocked(readConsentCampaignAudit).mockResolvedValue({ok:true,items:[{id:"event",kind:"APPROVED",createdAt:"2026-12-15T12:00:00Z",validUntil:"2026-12-15T12:30:00Z",deliveryCount:2,actor:{id:"staff",name:"Synthetic Reviewer",imageUrl:null}}]});
 render(<ConsentCampaignAuditHistory campaignKey="campaign"/>);
 expect(readConsentCampaignAudit).not.toHaveBeenCalled();fireEvent.click(screen.getByRole("button",{name:"Verlauf aktualisieren"}));
 await screen.findByText("Synthetic Reviewer");expect(readConsentCampaignAudit).toHaveBeenCalledWith("campaign");expect(screen.getByText("Versand freigegeben")).toBeInTheDocument();expect(screen.getByText(/Freigabe gültig bis/)).toHaveTextContent("12:30 UTC");
});
it("shows a safe retry after a failed audit read",async()=>{
 vi.mocked(readConsentCampaignAudit).mockRejectedValueOnce(Error("private details")).mockResolvedValue({ok:true,items:[]});
 render(<ConsentCampaignAuditHistory campaignKey="campaign"/>);fireEvent.click(screen.getByRole("button",{name:"Verlauf aktualisieren"}));await screen.findByRole("alert");expect(screen.queryByText(/private details/)).not.toBeInTheDocument();
 fireEvent.click(screen.getByRole("button",{name:"Verlauf aktualisieren"}));await screen.findByText(/noch keine Freigabe/);
});
