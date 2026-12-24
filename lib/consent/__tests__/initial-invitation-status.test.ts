import {it,expect} from "vitest";
import {mailState} from "../initial-invitation-status";

const row={state:"PREPARED",sentAt:null,providerMessageId:null,firstAttemptAt:null,expiresAt:new Date(100)};
it("selects only untouched members or safely cancelled unattempted mail",()=>{
 expect(mailState([],false,10)).toBe("NEW");
 expect(mailState([],true,10)).toBe("ANSWERED");
 expect(mailState([row],false,10)).toBe("PENDING");
 expect(mailState([{...row,state:"CANCELLED"}],false,10)).toBe("NEW");
 expect(mailState([{...row,state:"CANCELLED",firstAttemptAt:new Date()}],false,10)).toBe("CHECK");
 for(const state of ["HELD","UNCERTAIN","FAILED","PREPARED"])expect(mailState([{...row,state}],false,101)).toBe("CHECK");
});
it("counts a prior send to either parent even with a second unresolved contact",()=>{
 expect(mailState([row,{...row,state:"SENT"}],false,10)).toBe("SENT");
 expect(mailState([{...row,state:"EXPIRED",sentAt:new Date()}],false,10)).toBe("SENT");
});
