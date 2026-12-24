// @vitest-environment node
import {it,expect,vi,beforeEach} from "vitest";
import { sponsorUploadAction } from "../sponsor-delivery-actions";

const mocks = vi.hoisted(()=>({review:vi.fn(),create:vi.fn(),scan:vi.fn()}));
vi.mock("@/lib/email/mailer",()=>({sendMail:vi.fn()}));
vi.mock("../../attachment-storage",()=>({communicationAttachmentStorage:{}}));
vi.mock("../../attachment-service",()=>({createUploadedAttachment:mocks.create}));
vi.mock("../../providers/resend/record-text-transport",()=>({}));
vi.mock("../sponsor-delivery-config",()=>({sponsorDeliveryConfig:()=>({scanner:{}})}));
vi.mock("../sponsor-record-command",()=>({}));
vi.mock("../sponsor-record-status-recovery",()=>({}));
vi.mock("../sponsor-record-session",()=>({resolveScope:async()=>({tenantId:"t",actorUserId:"u",targetId:"s",tenantKey:"fc-allschwil"})}));
vi.mock("../sponsor-record-upload-scan",()=>({scanSponsorRecordUpload:mocks.scan}));
vi.mock("../sponsor-record-composer-actions",()=>({reviewSponsorRecordDraftAction:mocks.review}));

function upload(){
  const data=new FormData();
  data.set("document",new File(["test"],"sample.pdf",{type:"application/pdf"}));
  return sponsorUploadAction({tenantId:"t",actorUserId:"u"},"s",{},data);
}

beforeEach(()=>{
  vi.resetAllMocks();
  mocks.review.mockResolvedValue({ok:true,recipients:["linked@example.test"]});
  mocks.create.mockResolvedValue({id:"a",sanitizedFilename:"sample.pdf",contentType:"application/pdf",sizeBytes:4,storageKey:"private"});
});
it("rejects an unauthorized audience before storing any bytes",async()=>{
  mocks.review.mockResolvedValue({ok:false});
  expect(await upload()).toBeNull();
  expect(mocks.create).not.toHaveBeenCalled();
});
it.each(["BLOCKED","UNAVAILABLE","RETRY"])("hides the attachment on %s",async verdict=>{
  mocks.scan.mockResolvedValue(verdict);
  expect(await upload()).toBeNull();
});
it("scans for the reviewed audience and returns only safe metadata",async()=>{
  mocks.scan.mockResolvedValue("CLEARED");
  expect(await upload()).toEqual({id:"a",filename:"sample.pdf",contentType:"application/pdf",sizeBytes:4});
  expect(mocks.scan).toHaveBeenCalledWith({tenantId:"t",actorUserId:"u",tenantKey:"fc-allschwil",targetId:"s",attachmentId:"a",selectedEmails:["linked@example.test"]},{},{});
});
