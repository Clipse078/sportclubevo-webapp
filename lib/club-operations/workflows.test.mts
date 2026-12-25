import { test } from "vitest";
import {strict as assert} from "node:assert";
import {available, move, decide} from "./workflows";
test("stock accounting and independent review", () => {
const stock = {total:10, repair:1, loans:{}};
const issued = move(stock,"issue",7,"team:a");
assert.equal(available(issued),2);
assert.equal(available(stock),9);
assert.equal(available(move(issued,"return",3,"team:a")),5);
assert.throws(()=>move(issued,"return",8,"team:a"));
assert.throws(()=>move(issued,"return",1,"team:b"));
assert.throws(()=>move(issued,"issue",3,"team:b"));
assert.throws(()=>move(issued,"loss",3));
assert.throws(()=>move(stock,"repair",2));
assert.throws(()=>move(stock,"receive",0.5));
const x = {owner:"a",reviewer:"b",state:"submitted"} as const;
assert.equal(decide(x,"b","approved",""),"approved");
assert.throws(()=>decide(x,"a","approved",""));
assert.throws(()=>decide(x,"c","approved",""));
assert.throws(()=>decide(x,"b","rejected"," "));
assert.equal(decide(x,"b","returned","Bitte ergänzen"),"returned");
assert.equal(decide({...x,state:"returned"},"a","submitted",""),"submitted");
assert.throws(()=>decide({...x,state:"approved"},"b","rejected","nein"));

});
