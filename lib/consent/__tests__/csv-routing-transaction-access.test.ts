import {expect,it,vi} from "vitest";
import {bindAcceptedCsvRecipientRoutes} from "../csv-recipient-binding";
it("rejects a stale or different actor before any locked contact query or routing mutation",async()=>{
 const tx={$queryRaw:vi.fn()};
 const db={$transaction:vi.fn(async work=>work(tx))};
 const scope={tenantId:"fictional",actorPersonId:"operator",selection:["subject"],now:new Date(0)};
 for(const current of [null,{tenantId:"other",actorPersonId:"operator"},{tenantId:"fictional",actorPersonId:"different"}]){
  const authorizeInTransaction=vi.fn().mockResolvedValue(current);
  await expect(bindAcceptedCsvRecipientRoutes(db as never,scope,{db:db as never,authorize:vi.fn(),authorizeInTransaction})).rejects.toThrow("Consent access changed");
  expect(authorizeInTransaction).toHaveBeenCalledWith("ISSUE_LINK",tx);
  expect(tx.$queryRaw).not.toHaveBeenCalled();
 }
 await expect(bindAcceptedCsvRecipientRoutes(db as never,scope,{db:db as never,authorize:vi.fn()})).rejects.toThrow("Current CSV routing authority missing");
 expect(tx.$queryRaw).not.toHaveBeenCalled();
});
