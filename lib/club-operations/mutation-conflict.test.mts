import {describe,it,expect} from "vitest";
import {concurrentOperation} from "./mutation-conflict";
describe("exact club operation concurrency errors",()=>{
  it("recognises Prisma P2034 and raw serializable SQLSTATE conflicts",()=>{
    expect(concurrentOperation({code:"P2034"})).toBe(true);
    expect(concurrentOperation({code:"P2010",meta:{code:"40001"}})).toBe(true);
    expect(concurrentOperation({code:"P2010",meta:{driverAdapterError:{cause:{kind:"TransactionWriteConflict"}}}})).toBe(true);
    expect(concurrentOperation({code:"P2010",meta:{driverAdapterError:{cause:{originalCode:"40P01"}}}})).toBe(true);
  });
  it("does not mask unrelated raw query, unique, permission or application errors",()=>{
    for(const e of [null,new Error("40001"),{code:"P2010"},{code:"P2010",meta:{code:"23505"}},{code:"P2010",meta:{driverAdapterError:{cause:{kind:"UniqueConstraintViolation"}}}},{code:"P2002"},{code:"P2010",meta:{code:"42501"}}]){
      expect(concurrentOperation(e)).toBe(false);
    }
  });
});
