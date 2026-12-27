import {describe,it,expect} from "vitest";
import {consentDeliveryTone} from "../club-workflow-status";
describe("club workflow status colours",()=>{
 it.each([
  ["PREPARED","open"],["SENDING","progress"],["UNCERTAIN","waiting"],["SENT","success"],["HELD","waiting"],["ANSWERED","success"],["EXPIRED","danger"],["CANCELLED","neutral"],["unknown","neutral"],["constructor","neutral"],
 ])("maps %s to %s without guessing translated content",(code,tone)=>expect(consentDeliveryTone(code)).toBe(tone));
});

import { historicalConsentTone, requestDeadlineTone, requestNoticeTone, requestStatusTone } from "../club-workflow-status";

describe("form and evidence statuses",()=>{
 it("keeps archives neutral and refused requests visibly distinct from drafts",()=>{
  expect(requestStatusTone("draft")).toBe("neutral");
  expect(requestStatusTone("submitted")).toBe("open");
  expect(requestStatusTone("returned")).toBe("waiting");
  expect(requestStatusTone("approved")).toBe("success");
  expect(requestStatusTone("rejected")).toBe("danger");
  expect(requestStatusTone("withdrawn")).toBe("neutral");
  expect(requestStatusTone("approved",true)).toBe("neutral");
 });
 it("does not show due-today work as overdue or completed",()=>{
  expect(requestDeadlineTone({expired:false,today:true})).toBe("waiting");
  expect(requestDeadlineTone({expired:true,today:false})).toBe("danger");
  expect(requestDeadlineTone({expired:false,today:false})).toBeUndefined();
 });
 it("does not interpret unknown historical consent decisions as granted",()=>{
  expect(historicalConsentTone("Erteilt")).toBe("success");
  expect(historicalConsentTone("Abgelehnt")).toBe("danger");
  expect(historicalConsentTone("Widerrufen")).toBe("danger");
  expect(historicalConsentTone("Unbekannt")).toBe("neutral");
 });
 it("distinguishes actual success from blocked review and no change",()=>{
  expect(requestNoticeTone("assigned")).toBe("success");
  expect(requestNoticeTone("batch")).toBe("success");
  expect(requestNoticeTone("unchanged")).toBe("neutral");
  expect(requestNoticeTone("inactive")).toBe("danger");
  expect(requestNoticeTone("stock")).toBe("waiting");
 });
});
