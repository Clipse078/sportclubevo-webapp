import { describe, expect, it } from "vitest";
import { personDetailForViewer } from "../person-detail-projection";
import { canSeeRoleMemberIdentities } from "@/lib/roles/access";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";

const synthetic = {
  id:"fictional-person", firstName:"Test", lastName:"Fiktiv",
  guardianFirstName:"Fiktiv",guardianLastName:"Kontakt",guardianEmail:"guardian@example.invalid",guardianPhone:"0000",
  userId:"fictional-user",user:{id:"fictional-user",email:"login@example.invalid",isActive:true},
  email:"masterdata@example.invalid",
};

describe("permission-specific person-detail client projection",()=>{
  it("never serializes unauthorized legacy guardian or account values",()=>{
    const projection=personDetailForViewer(synthetic,{
      canViewGuardian:false,canViewAccount:canSeeRoleMemberIdentities([P.PEOPLE_VIEW,P.ROLES_VIEW]),
    });
    expect(projection).toMatchObject({guardianFirstName:null,guardianLastName:null,guardianEmail:null,guardianPhone:null,userId:null,user:null});
    expect(JSON.stringify(projection)).not.toMatch(/guardian@example.invalid|login@example.invalid|fictional-user/);
    expect(projection.email).toBe(synthetic.email); // legacy basic contact contract remains
    expect(synthetic.userId).toBe("fictional-user");
  });
  it("preserves only the separately authorized sector",()=>{
    const guardian=personDetailForViewer(synthetic,{canViewGuardian:true,canViewAccount:false});
    expect(guardian.guardianEmail).toBe(synthetic.guardianEmail);
    expect(guardian.user).toBeNull();
    const account=personDetailForViewer(synthetic,{canViewGuardian:false,canViewAccount:canSeeRoleMemberIdentities([P.USERS_VIEW])});
    expect(account.user).toEqual(synthetic.user);
    expect(account.guardianEmail).toBeNull();
  });
});
