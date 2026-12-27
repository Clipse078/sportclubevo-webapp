import {beforeEach,expect,it,vi} from "vitest";
import type {ConsentWriteDependencies} from "../write-service";
import {withDispatchAdminAuthority} from "../dispatch-admin-transaction";
const m=vi.hoisted(()=>({operator:vi.fn(),tx:vi.fn(),session:vi.fn(),run:vi.fn()}));
vi.mock("../dispatch-operator-access",()=>({loadConsentDispatchOperator:m.operator}));
const actor={tenantId:"fixture",actorPersonId:"person"};
const owner={tenantId:"fixture",actor:"person",operatorId:"account"};
const tx={role:"fixture transaction"};
const deps={db:{$transaction:m.tx},authorize:m.session,authorizeInTransaction:m.session} as ConsentWriteDependencies;
beforeEach(()=>{
 vi.resetAllMocks();
 m.session.mockResolvedValue(actor);m.operator.mockResolvedValue({id:"account"});m.tx.mockImplementation(async run=>run(tx));m.run.mockResolvedValue(true);
});
it("requires the trusted adapter and exact same live session and operator inside the same serializable transaction",async()=>{
 expect(await withDispatchAdminAuthority(deps,actor,"account",m.run)).toBe(true);
 expect(m.tx).toHaveBeenCalledWith(expect.any(Function),{isolationLevel:"Serializable"});
 expect(m.session).toHaveBeenCalledWith("ISSUE_LINK",tx);
 expect(m.operator).toHaveBeenCalledWith(tx,owner);
 expect(m.run).toHaveBeenCalledWith(tx,owner);
});
it("fails closed for missing transactional authority, revocation, stale actor or account relinking",async()=>{
 await expect(withDispatchAdminAuthority({...deps,authorizeInTransaction:undefined},actor,"account",m.run)).rejects.toThrow();
 for(const changed of [null,{...actor,tenantId:"foreign"},{...actor,actorPersonId:"another"}]){
  m.session.mockResolvedValueOnce(changed);
  await expect(withDispatchAdminAuthority(deps,actor,"account",m.run)).rejects.toThrow();
 }
 m.operator.mockResolvedValueOnce(null);
 await expect(withDispatchAdminAuthority(deps,actor,"account",m.run)).rejects.toThrow();
 expect(m.run).not.toHaveBeenCalled();
});
