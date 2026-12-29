import { auth } from "@/auth";
import { ownAccountMembershipScope } from "@/lib/auth/active-tenant-membership";
import { readNativeMemberSchedule } from "@/lib/mobile/native-member-schedule";
import { nativeWorkReadEnabled } from "@/lib/mobile/native-work-runtime";
import { mobileReadRequestError, mobileReadResponse } from "@/lib/mobile/native-read-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Additive read-only foundation; do not activate until full native acceptance.
 * POST is deliberately unimplemented until commands have independent live safeguards. */
export async function GET(request: Request) {
  if (!nativeWorkReadEnabled()) return mobileReadResponse({ error: "NOT_AVAILABLE" }, 404);
  const invalid = mobileReadRequestError(request);
  if (invalid) return invalid;
  try {
    const user = (await auth())?.user;
    if (!user?.id) return mobileReadResponse({ error: "UNAUTHENTICATED" }, 401);
    const scope = ownAccountMembershipScope(user);
    if (!scope) return mobileReadResponse({ error: "FORBIDDEN" }, 403);
    const result = await readNativeMemberSchedule(scope);
    return result ? mobileReadResponse(result) : mobileReadResponse({ error: "FORBIDDEN" }, 403);
  } catch {
    return mobileReadResponse({ error: "NOT_AVAILABLE" }, 503);
  }
}
