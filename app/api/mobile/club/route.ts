import { auth } from "@/auth";
import { prisma } from "@/lib/db/prisma";
import { mobileJson, rejectedMobileRead } from "@/lib/mobile/private-response";
import { readMemberClubBranding } from "@/lib/tenant-runtime/member-club-branding";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const rejected = rejectedMobileRead(request);
  if (rejected) return rejected;
  try {
    const result = await readMemberClubBranding(prisma, (await auth())?.user);
    if (result.status !== 200) return mobileJson({ error: result.status === 401 ? "UNAUTHENTICATED" : "FORBIDDEN" }, result.status);
    return mobileJson(result.body, 200);
  } catch { return mobileJson({error: "NOT_AVAILABLE"}, 503); }
}
