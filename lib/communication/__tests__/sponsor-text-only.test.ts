import { expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("../record-https-scanner", () => ({configuredRecordByteScanner: () => null}));
import { sponsorDeliveryConfig } from "../sponsor/sponsor-delivery-config";

const env = { ...process.env, VERCEL_ENV: "preview", SCE_SPONSOR_DELIVERY_ENV: "preview",
  SCE_SPONSOR_DELIVERY_TENANT: "synthetic", SCE_SPONSOR_REVIEW_KEY_HEX: "a".repeat(64),
  SCE_SPONSOR_TEXT_ONLY: "true" };
it("requires explicit opt-in without a scanner and retains tenant, key and deployment gates", () => {
  expect(sponsorDeliveryConfig("synthetic", env)?.scanner).toBeNull();
  expect(sponsorDeliveryConfig("other", env)).toBeNull();
  for (const override of [{SCE_SPONSOR_TEXT_ONLY:"false"}, {SCE_SPONSOR_REVIEW_KEY_HEX:""},
    {SCE_SPONSOR_DELIVERY_ENV:"production"}]) {
    expect(sponsorDeliveryConfig("synthetic", {...env,...override})).toBeNull();
  }
});
