import { NextRequest, NextResponse } from "next/server";
import { deleteOrphanedLogo, uploadSponsorLogo } from "@/lib/assets/storage";
import { MAX_LOGO_FILE_SIZE_BYTES, validateLogoUploadFile } from "@/lib/assets/validation";
import { prisma } from "@/lib/db/prisma";
import { requireSponsorApiManage } from "@/lib/sponsoring/sponsor-api-access";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const access = await requireSponsorApiManage();
  if (!access.ok) return access.response;

  const { id } = await params;
  const { tenantId, tenantKey } = access.ctx;
  const sponsor = await prisma.sponsorOrganisation.findFirst({
    where: { id, tenantId },
    select: { logoUrl: true },
  });
  if (!sponsor) return NextResponse.json({ error: "Sponsor nicht gefunden." }, { status: 404 });

  const contentLength = Number(request.headers.get("content-length"));
  if (contentLength > MAX_LOGO_FILE_SIZE_BYTES + 16 * 1024) {
    return NextResponse.json({ error: "Das Logo darf maximal 2 MB gross sein." }, { status: 413 });
  }
  const form = await request.formData().catch(() => null);
  const files = form?.getAll("file") ?? [];
  const file = files[0];
  if (files.length !== 1 || !(file instanceof File) || file.size === 0) {
    return NextResponse.json({ error: "Bitte genau eine Bilddatei auswählen." }, { status: 400 });
  }
  const validation = validateLogoUploadFile(file);
  if (!validation.ok) return NextResponse.json({ error: validation.error }, { status: 400 });

  const uploaded = await uploadSponsorLogo(tenantKey, id, new Uint8Array(await file.arrayBuffer()), validation.mimeType);
  if (!uploaded.ok) return NextResponse.json({ error: uploaded.error }, { status: uploaded.status });

  const { count } = await prisma.sponsorOrganisation.updateMany({
    where: { id, tenantId, logoUrl: sponsor.logoUrl },
    data: { logoUrl: uploaded.publicUrl },
  });
  if (!count) {
    await deleteOrphanedLogo(uploaded.publicUrl, "");
    return NextResponse.json({ error: "Das Logo wurde zwischenzeitlich geändert. Bitte erneut versuchen." }, { status: 409 });
  }
  await deleteOrphanedLogo(sponsor.logoUrl, uploaded.publicUrl);
  return NextResponse.json({ logoUrl: uploaded.publicUrl });
}
