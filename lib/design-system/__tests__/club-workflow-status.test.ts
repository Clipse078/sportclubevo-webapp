import {describe,it,expect} from "vitest";
import {consentDeliveryTone} from "../club-workflow-status";
describe("club workflow status colours",()=>{
 it.each([
  ["PREPARED","open"],["SENDING","progress"],["UNCERTAIN","waiting"],["SENT","success"],["HELD","waiting"],["ANSWERED","success"],["EXPIRED","danger"],["CANCELLED","neutral"],["unknown","neutral"],["constructor","neutral"],
 ])("maps %s to %s without guessing translated content",(code,tone)=>expect(consentDeliveryTone(code)).toBe(tone));
});
