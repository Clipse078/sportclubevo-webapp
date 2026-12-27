import { beforeEach,describe,expect,it,vi } from "vitest";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
const source=vi.hoisted(()=>({fresh:vi.fn(),person:vi.fn()}));
vi.mock("@/lib/permissions/services/effective-permission-resolver",()=>({readFreshRecordSources:source.fresh}));
import {loadConsentDispatchOperator} from "../dispatch-operator-access";
const db={person:{findFirst:source.person}};
const owner={tenantId:"synthetic",actor:"fictional-person",operatorId:"fictional-user"};
const keys=[P.CONSENT_LINK_ISSUE,P.PEOPLE_CONTACT_VIEW,P.PEOPLE_VIEW];
beforeEach(()=>{
  vi.resetAllMocks();
  source.person.mockResolvedValue({tenant:{key:"synthetic-key"},user:{id:owner.operatorId,email:"fictional@example.invalid"}});
  source.fresh.mockResolvedValue({tenant:keys,platform:[],denied:new Set()});
});
describe("scheduled consent operator authority",()=>{
  it("checks exact current person, linked user, active tenant and canonical live rights",async()=>{
    expect(await loadConsentDispatchOperator(db as never,owner)).toMatchObject({id:owner.operatorId});
    expect(source.person).toHaveBeenCalledExactlyOnceWith({
      where:{tenantId:owner.tenantId,id:owner.actor,isActive:true,tenant:{status:"ACTIVE"},user:{id:owner.operatorId,isActive:true}},
      select:{tenant:{select:{key:true}},user:{select:{id:true,email:true}}},
    });
    expect(source.fresh).toHaveBeenCalledWith(db,{tenantId:owner.tenantId,tenantKey:"synthetic-key",userId:owner.operatorId});
  });
  it.each(keys)("explicit denial of %s blocks even an inherited grant and changes on the next call",async key=>{
    expect(await loadConsentDispatchOperator(db as never,owner)).not.toBeNull();
    source.fresh.mockResolvedValue({tenant:keys,platform:keys,denied:new Set([key])});
    expect(await loadConsentDispatchOperator(db as never,owner)).toBeNull();
    expect(source.fresh).toHaveBeenCalledTimes(2);
  });
  it("does not accept an inactive membership, missing required right or mismatched person",async()=>{
    source.fresh.mockResolvedValueOnce(null);
    expect(await loadConsentDispatchOperator(db as never,owner)).toBeNull();
    source.fresh.mockResolvedValueOnce({tenant:keys.slice(1),platform:[],denied:new Set()});
    expect(await loadConsentDispatchOperator(db as never,owner)).toBeNull();
    source.person.mockResolvedValueOnce({tenant:{key:"synthetic-key"},user:{id:"unrelated",email:"other@example.invalid"}});
    expect(await loadConsentDispatchOperator(db as never,owner)).toBeNull();
    expect(source.fresh).toHaveBeenCalledTimes(2);
  });
});
