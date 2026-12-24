import {it,expect} from "vitest";
import { sponsorDeliveryConfig } from "../sponsor-delivery-config";

const preview = {
  NODE_ENV:"test", VERCEL_ENV:"preview", SCE_SPONSOR_DELIVERY_ENV:"preview",
  SCE_SPONSOR_DELIVERY_TENANT:"test-club", SCE_SPONSOR_REVIEW_KEY_HEX:"ab".repeat(32),
  SCE_RECORD_SCANNER_PROVIDER:"clamav-private", SCE_RECORD_SCANNER_TOKEN:"t".repeat(44),
  SCE_RECORD_SCANNER_ORIGIN:"https://scanner.example.test",
} as const;

it("isolates sponsor delivery by active club and deployment",()=>{
  expect(sponsorDeliveryConfig("test-club",preview)?.reviewKey.byteLength).toBe(32);
  expect(sponsorDeliveryConfig("other",preview)).toBeNull();
  expect(sponsorDeliveryConfig("test-club",{...preview,VERCEL_ENV:"production"})).toBeNull();
});
it("requires both confirmation and a configured private scanner",()=>{
  for(const key of Object.keys(preview).filter(key=>key.startsWith("SCE_"))) {
    expect(sponsorDeliveryConfig("test-club",{...preview,[key]:""})).toBeNull();
  }
});
