import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { encodeSyntheticVisualEvidence } from "../emit-synthetic-visual-evidence";

const metadata={label:"synthetic-test-390",head:"a".repeat(40),width:390,height:900,quality:65};
function fixture(size:number){const jpeg=Buffer.alloc(size,0x42);jpeg[0]=0xff;jpeg[1]=0xd8;jpeg[size-2]=0xff;jpeg[size-1]=0xd9;return jpeg;}
describe("bounded synthetic visual review transport",()=>{
  it("records the exact candidate and reassembles ordered bounded JPEG parts",()=>{
    const jpeg=fixture(95_000);
    const {header,parts}=encodeSyntheticVisualEvidence(metadata,jpeg);
    expect(header).toMatchObject({...metadata,bytes:jpeg.length,contentType:"image/jpeg",sha256:createHash("sha256").update(jpeg).digest("hex")});
    expect(parts.length).toBe(header.parts);
    expect(parts.every((p,i)=>p.part===i+1&&p.total===parts.length&&p.data.length<=24000&&p.head===metadata.head)).toBe(true);
    expect(Buffer.from(parts.map(p=>p.data).join(""),"base64").equals(jpeg)).toBe(true);
  });
  it("rejects non-JPEG, unbounded, unlabelled and non-exact evidence",()=>{
    const jpeg=fixture(100);
    expect(()=>encodeSyntheticVisualEvidence(metadata,Buffer.alloc(100))).toThrow();
    expect(()=>encodeSyntheticVisualEvidence(metadata,fixture(120001))).toThrow();
    expect(()=>encodeSyntheticVisualEvidence({...metadata,label:"../unsafe"},jpeg)).toThrow();
    expect(()=>encodeSyntheticVisualEvidence({...metadata,head:"latest"},jpeg)).toThrow();
  });
});
