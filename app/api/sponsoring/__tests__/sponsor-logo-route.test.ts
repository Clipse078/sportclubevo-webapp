import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "../organisations/[id]/logo/route";

const mocks = vi.hoisted(() => ({
  access: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn(),
  upload: vi.fn(), cleanup: vi.fn(),
}));
vi.mock("@/lib/sponsoring/sponsor-api-access", () => ({ requireSponsorApiManage: mocks.access }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { sponsorOrganisation: mocks } }));
vi.mock("@/lib/assets/storage", () => ({
  uploadSponsorLogo: mocks.upload, deleteOrphanedLogo: mocks.cleanup,
}));

const context = { params: Promise.resolve({ id: "sponsor-1" }) };
function request(files: File[] = [new File(["test"], "logo.png", { type: "image/png" })]) {
  const form = new FormData();
  for (const file of files) form.append("file", file);
  return new NextRequest("http://localhost/api/sponsoring/organisations/sponsor-1/logo", {
    method: "POST", body: form,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.access.mockResolvedValue({ ok: true, ctx: { tenantId: "tenant-1", tenantKey: "fca" } });
  mocks.findFirst.mockResolvedValue({ logoUrl: "old-url" });
  mocks.upload.mockResolvedValue({ ok: true, publicUrl: "new-url" });
  mocks.updateMany.mockResolvedValue({ count: 1 });
});

describe("sponsor logo upload", () => {
  it("rejects insufficient permissions before looking up a sponsor", async () => {
    mocks.access.mockResolvedValue({ ok: false, response: new NextResponse(null, { status: 403 }) });
    expect((await POST(request(), context)).status).toBe(403);
    expect(mocks.findFirst).not.toHaveBeenCalled();
  });

  it("rejects an organisation outside the current tenant", async () => {
    mocks.findFirst.mockResolvedValue(null);
    expect((await POST(request(), context)).status).toBe(404);
    expect(mocks.findFirst).toHaveBeenCalledWith({
      where: { id: "sponsor-1", tenantId: "tenant-1" }, select: { logoUrl: true },
    });
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("rejects invalid formats and multiple files without uploading", async () => {
    const svg = new File(["<svg/>"], "logo.svg", { type: "image/svg+xml" });
    expect((await POST(request([svg]), context)).status).toBe(400);
    const png = new File(["test"], "logo.png", { type: "image/png" });
    expect((await POST(request([png, png]), context)).status).toBe(400);
    expect(mocks.upload).not.toHaveBeenCalled();
  });

  it("updates the tenant-scoped logo and cleans up the previous upload", async () => {
    const result = await POST(request(), context);
    expect(result.status).toBe(200);
    expect(await result.json()).toEqual({ logoUrl: "new-url" });
    expect(mocks.upload).toHaveBeenCalledWith("fca", "sponsor-1", expect.any(Uint8Array), "image/png");
    expect(mocks.updateMany).toHaveBeenCalledWith({
      where: { id: "sponsor-1", tenantId: "tenant-1", logoUrl: "old-url" }, data: { logoUrl: "new-url" },
    });
    expect(mocks.cleanup).toHaveBeenCalledWith("old-url", "new-url");
  });

  it("discards the competing blob if the logo changed before save", async () => {
    mocks.updateMany.mockResolvedValue({ count: 0 });
    expect((await POST(request(), context)).status).toBe(409);
    expect(mocks.cleanup).toHaveBeenCalledWith("new-url", "");
    expect(mocks.cleanup).not.toHaveBeenCalledWith("old-url", "new-url");
  });
});
