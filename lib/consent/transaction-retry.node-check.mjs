import {test} from "node:test";
import assert from "node:assert/strict";
import {isConsentSerializationFailure as retry} from "./transaction-retry.ts";
test("Prisma transactions and raw row locks recognise serialisation and deadlock aborts",()=>{
 for(const error of [{code:"P2034"},{code:"P2010",meta:{code:"40001"}},{code:"P2010",meta:{code:"40P01"}}])assert.equal(retry(error),true);
});
test("unrelated failures and error-message lookalikes never retry",()=>{
 for(const error of [null,{},Error("could not serialize access"),{code:"P2010",meta:{code:"23505"}},{code:"P2010",meta:{code:"42P01"}},{code:"P2002"},{code:"P2010",meta:null}])assert.equal(retry(error),false);
});

test("adapter-pg nested raw and bare failures recognise only explicit abort codes",()=>{
 for(const code of ["40001","40P01"]){
  assert.equal(retry({code:"P2010",meta:{driverAdapterError:{cause:{originalCode:code,kind:"TransactionWriteConflict"}}}}),true);
  assert.equal(retry({name:"DriverAdapterError",cause:{originalCode:code,kind:"TransactionWriteConflict"}}),true);
 }
 for(const code of ["23505","P0001","42P01"]){
  assert.equal(retry({code:"P2010",meta:{driverAdapterError:{cause:{originalCode:code}}}}),false);
  assert.equal(retry({name:"DriverAdapterError",cause:{originalCode:code}}),false);
 }
 assert.equal(retry({code:"P2010",meta:{driverAdapterError:{cause:{originalMessage:"40001"}}}}),false);
});
