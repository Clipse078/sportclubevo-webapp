import {test} from "node:test";
import assert from "node:assert/strict";
import {isConsentSerializationFailure as retry} from "./transaction-retry.ts";
test("Prisma transactions and raw row locks recognise serialisation and deadlock aborts",()=>{
 for(const error of [{code:"P2034"},{code:"P2010",meta:{code:"40001"}},{code:"P2010",meta:{code:"40P01"}}])assert.equal(retry(error),true);
});
test("unrelated failures and error-message lookalikes never retry",()=>{
 for(const error of [null,{},Error("could not serialize access"),{code:"P2010",meta:{code:"23505"}},{code:"P2010",meta:{code:"42P01"}},{code:"P2002"},{code:"P2010",meta:null}])assert.equal(retry(error),false);
});
