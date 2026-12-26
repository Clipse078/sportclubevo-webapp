import {test,expect} from "vitest";
import {audienceCount} from "./audience-count";
test("one guardian of multiple children or also a member is counted once",()=>{
  const count=audienceCount();
  count.add("one",true);
  count.add("one",true);
  count.add("one",false);
  count.add("two",false);
  count.add("inactive",true);
  count.add("",true);
  expect(count.keys()).toEqual(["one","two","inactive"]);
  expect(count.summary(["one","two","outside"])).toEqual({total:2,viaGuardian:1});
  expect(count.summary([])).toEqual({total:0,viaGuardian:0});
});
