import { describe, expect, it } from "vitest";
import { canReviewMembershipFamily } from "../family-access";

const ctx={tenantId:"club",userId:"actor",permissionKeys:new Set(["finance.view","finance.admin","people.view"])};
describe("family relationship review authority",()=>{
  it("requires separate people contact visibility, not finance administration",()=>{
    expect(canReviewMembershipFamily(ctx)).toBe(false);
    for(const key of ["people.contact.view","people.contact.manage"]){
      expect(canReviewMembershipFamily({...ctx,permissionKeys:new Set([...ctx.permissionKeys,key])})).toBe(true);
    }
  });
  it("denial wins over a manage grant, and membership or finance visibility must not be denied",()=>{
    const reviewer={...ctx,permissionKeys:new Set([...ctx.permissionKeys,"people.contact.manage","people.contact.view"])};
    for(const key of ["people.contact.view","people.view","finance.view"]){
      expect(canReviewMembershipFamily({...reviewer,deniedPermissionKeys:new Set([key])})).toBe(false);
    }
    expect(canReviewMembershipFamily({...reviewer,permissionKeys:new Set(["finance.view","finance.admin","people.contact.view"])})).toBe(false);
  });
});
