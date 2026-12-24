import {test} from "node:test";
import assert from "node:assert/strict";
import {mergeOrder} from "../lib/club-development/development-order";
test("preserve out-of-scope sibling positions",()=>{
 assert.deepEqual(mergeOrder(["a","hidden","b"],["a","b"],["a","b"],["b","a"]),["b","hidden","a"]);
});
test("reject stale, duplicate and unrelated IDs",()=>{
 assert.equal(mergeOrder(["b","a"],["a","b"],["a","b"],["b","a"]),null);
 assert.equal(mergeOrder([],["a","b"],["a","b"],["b","b"]),null);
 assert.equal(mergeOrder([],["a","b"],["a","b"],["b","other"]),null);
});
