import { auth } from "@/auth";
import { prisma } from "@/lib/db/prisma";
import { readMemberWork } from "@/lib/mobile/member-work";
import { mobileJson, rejectedMobileRead } from "@/lib/mobile/private-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const rejected = rejectedMobileRead(request);
  if (rejected) return rejected;
  try {
    const result = await readMemberWork(prisma, (await auth())?.user);
    if (result.status !== 200) return mobileJson({ error: result.status === 401 ? "UNAUTHENTICATED" : result.status === 409 ? "SCOPE_CHANGED" : "FORBIDDEN" }, result.status);
    return mobileJson(result.body, 200);
  } catch { return mobileJson({ error: "NOT_AVAILABLE" }, 503); }
}

/** Commands remain deliberately disabled until their independent transactional
 * authority and version gates pass. Older installed clients fail closed. */
export async function POST() {
  return mobileJson({ error: "COMMANDS_NOT_AVAILABLE" }, 405);
}
