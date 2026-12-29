import { auth } from "@/auth";
import { prisma } from "@/lib/db/prisma";
import { ownAccountMembershipScope } from "@/lib/auth/active-tenant-membership";
import { readMemberPrivacyNotice } from "@/lib/consent/member-privacy-notice";
import { memberPrivacyPolicyScope, memberPrivacyReadEnabled } from "@/lib/consent/member-privacy-runtime";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(body: unknown, status: number) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store, max-age=0", Vary: "Cookie", "X-Content-Type-Options": "nosniff" },
  });
}

/** Proposed, explicitly switched-off by default. Auth.js session only; no
 * query IDs, cross-club impersonation, consent mutation or outbound delivery. */
export async function GET(request: Request) {
  if (!memberPrivacyReadEnabled(process.env)) return json({ error: "NOT_AVAILABLE" }, 404);
  if (new URL(request.url).search) return json({ error: "INVALID_REQUEST" }, 400);
  if (request.headers.get("sec-fetch-site") === "cross-site") return json({ error: "FORBIDDEN" }, 403);
  try {
    const user = (await auth())?.user;
    if (!user?.id) return json({ error: "UNAUTHENTICATED" }, 401);
    const identity = ownAccountMembershipScope(user);
    if (!identity) return json({ error: "FORBIDDEN" }, 403);
    const policy = memberPrivacyPolicyScope(process.env, identity.tenantId);
    const result = await readMemberPrivacyNotice(prisma, user, policy);
    if (result.status !== 200) return json({ error: result.status === 401 ? "UNAUTHENTICATED" : "FORBIDDEN" }, result.status);
    return json(result.body, 200);
  } catch {
    // No policy content, configuration, user identifier or database error in the response.
    return json({ error: "NOT_AVAILABLE" }, 503);
  }
}
