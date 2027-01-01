// Review-only evidence from the existing, explicitly synthetic, local QA job.
// Never use this emitter for hosted, production, user-provided or operational data.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import type { Page } from "playwright";
import { assertSafeVerificationDatabase, assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import {
  SCE_DS2_07G_VERIFICATION_TENANT_ID,
  SCE_DS2_07G_VERIFICATION_PERSONA_EMAIL,
} from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";

const ORIGIN = "http://127.0.0.1:3000";
const MAX_BYTES = 120_000;
const PART_CHARS = 24_000;

type VisualEvidenceMetadata = {label:string; head:string; width:number; height:number; quality:number};
export function encodeSyntheticVisualEvidence(metadata: VisualEvidenceMetadata, jpeg: Buffer) {
  assert(/^[a-z0-9-]{1,64}$/.test(metadata.label));
  assert(/^[0-9a-f]{40}$/.test(metadata.head));
  assert(Number.isInteger(metadata.width) && metadata.width > 0 && metadata.width <= 3440);
  assert(Number.isInteger(metadata.height) && metadata.height > 0 && metadata.height <= 1800);
  assert(Number.isInteger(metadata.quality) && metadata.quality >= 40 && metadata.quality <= 70);
  assert(jpeg.length > 4 && jpeg.length <= MAX_BYTES, "Synthetic review image exceeds bounded log payload");
  assert(jpeg[0] === 0xff && jpeg[1] === 0xd8 && jpeg.at(-2) === 0xff && jpeg.at(-1) === 0xd9, "Only JPEG evidence");
  const encoded = jpeg.toString("base64");
  const total = Math.ceil(encoded.length / PART_CHARS);
  const hash = createHash("sha256").update(jpeg).digest("hex");
  const header = {...metadata, contentType:"image/jpeg", bytes:jpeg.length, sha256:hash, parts:total};
  const parts = Array.from({length:total},(_,index)=>({
    label: metadata.label, head:metadata.head, part:index+1,total,
    data:encoded.slice(index*PART_CHARS,(index+1)*PART_CHARS),
  }));
  return {header, parts};
}

export async function emitSyntheticVisualEvidence(page: Page, label: string, expectedPath: string) {
  assert.equal(process.env.APP_ENV,"local");
  assert.equal(process.env.CI,"true");
  assertVerificationMutationAuthorized();
  const database = assertSafeVerificationDatabase();
  assert.equal(process.env.DATABASE_URL,database);
  assert.equal(process.env.DIRECT_URL,database);
  const actual = new URL(page.url());
  assert.equal(actual.origin,ORIGIN);
  assert.equal(actual.pathname,expectedPath);
  assert(expectedPath.startsWith("/dashboard/"));
  const session = await page.request.get(ORIGIN+"/api/auth/session");
  assert(session.ok());
  const {user} = await session.json();
  assert.equal(user?.email,SCE_DS2_07G_VERIFICATION_PERSONA_EMAIL);
  assert.equal(user?.activeTenantId,SCE_DS2_07G_VERIFICATION_TENANT_ID);
  const viewport = page.viewportSize();
  assert(viewport);
  const head = execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim();
  let quality = 65;
  let jpeg = await page.screenshot({type:"jpeg",quality,fullPage:false,animations:"disabled",caret:"hide"});
  for(const next of [55,40]){
    if(jpeg.length <= MAX_BYTES) break;
    quality=next;
    jpeg=await page.screenshot({type:"jpeg",quality,fullPage:false,animations:"disabled",caret:"hide"});
  }
  const result=encodeSyntheticVisualEvidence({label,head,width:viewport.width,height:viewport.height,quality},jpeg);
  console.log("SCE_SYNTHETIC_VISUAL_HEADER "+JSON.stringify(result.header));
  for(const part of result.parts) console.log("SCE_SYNTHETIC_VISUAL_PART "+JSON.stringify(part));
}
