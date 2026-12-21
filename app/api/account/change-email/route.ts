import { createHash, randomInt, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/auth";
import { prisma } from "@/lib/db/prisma";
import { verifyPassword } from "@/lib/auth/password";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { sendMail } from "@/lib/email/mailer";
import { loginEmailCode } from "@/lib/email/templates/login-email-code";
import { checkApplicationRateLimit } from "@/lib/security/abuse-policy";
import { resolveSecurityLinkBaseUrl } from "@/lib/server/security-link-url";

const email = z.string().trim().toLowerCase().max(254).email();
const code = z.string().regex(/^\d{8}$/);
const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("assist"), recovery: z.boolean().optional(), targetId: z.string().min(1).max(128), email, currentPassword: z.string().min(1).max(1024) }),
  z.object({ action: z.literal("request"), email, currentPassword: z.string().min(1).max(1024) }),
  z.object({ action: z.literal("recover"), email, newCode: code, currentPassword: z.string().min(1).max(1024) }),
  z.object({ action: z.literal("confirm"), email, oldCode: code, newCode: code, currentPassword: z.string().max(1024).optional() }),
  z.object({ action: z.literal("cancel") }),
]);
const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });
const expired = () => fail("Die Codes sind abgelaufen oder ungültig. Bitte neu anfordern.", 410);
const unavailable = () => fail("Diese Adresse kann nicht verwendet werden.", 409);
const limited = () => fail("Zu viele Versuche. Bitte später erneut versuchen.", 429);

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return fail("Bitte erneut anmelden.", 401);
  if (session.user.isImpersonating) return fail("Im Vertretungsmodus nicht möglich.", 403);
  if (req.headers.get("sec-fetch-site") === "cross-site" ||
      req.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return fail("Ungültige Anfrage.", 403);
  }
  const parsed = input.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return fail("Bitte prüfe deine Eingaben.");
  const actorId = session.user.id;
  const data = parsed.data;
  const userId = data.action === "assist" ? data.targetId : actorId;
  const tenantId = session.user.activeTenantId;
  if (data.action === "assist") {
    const denied = () => fail("Für dieses Konto ist keine Änderung über den Verein möglich.", 403);
    if (!tenantId || actorId === userId) return denied();
    const { requireApiPermission } = await import("@/lib/permissions/require-api-permission");
    const { PERMISSIONS } = await import("@/lib/permissions/permissions");
    const access = await requireApiPermission(PERMISSIONS.USERS_MANAGE);
    if (!access.ok || access.session.user?.id !== actorId || access.session.user.activeTenantId !== tenantId) return denied();
    if (!checkApplicationRateLimit("forgotPassword", "assist:" + actorId).allowed) return limited();
    const admin = await prisma.user.findFirst({
      where: { id: actorId, isActive: true, tenantMemberships: { some: { tenantId, isActive: true } } },
      select: { passwordHash: true },
    });
    if (!admin || !(await verifyPassword(data.currentPassword, admin.passwordHash))) return denied();
    const member = await prisma.user.findFirst({
      where: { id: userId, isActive: true, tenantMemberships: { some: { tenantId, isActive: true } },
        userRoles: { none: { role: { scope: "PLATFORM" } } } },
      select: { id: true },
    });
    if (!member) return denied();
  }
  const pending = prisma.loginEmailChallenge;
  if (data.action === "cancel") {
    await pending.deleteMany({ where: { userId } });
    return NextResponse.json({ cancelled: true });
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, passwordHash: true, passwordChangedAt: true, isActive: true },
  });
  if (!user?.isActive) return fail("Bitte erneut anmelden.", 401);
  if (data.email === user.email.toLowerCase()) return fail("Bitte wähle eine andere E-Mail-Adresse.");

  // Bind both proofs to this user, destination and current credential version.
  const digestFor = (oldCode: string, newCode: string) =>
    createHash("sha256").update(JSON.stringify([
      userId, user.email, user.passwordHash, user.passwordChangedAt, data.email, oldCode, newCode,
    ])).digest("hex");

  if (data.action === "request" || data.action === "assist") {
    if (!checkApplicationRateLimit("forgotPassword", "email-change:" + userId).allowed) return limited();
    if (data.action === "request" && !(await verifyPassword(data.currentPassword, user.passwordHash))) {
      return fail("Das aktuelle Passwort ist falsch.");
    }
    const existing = await prisma.user.findFirst({
      where: { email: { equals: data.email, mode: "insensitive" } }, select: { id: true },
    });
    if (existing) return data.action === "assist" ? fail("Anfrage nicht möglich.") : unavailable();
    const oldCode = String(randomInt(10_000_000, 100_000_000));
    let newCode = oldCode;
    while (newCode === oldCode) newCode = String(randomInt(10_000_000, 100_000_000));
    const now = Date.now();
    const assisted = data.action === "assist";
    const recovery = data.action === "assist" && data.recovery === true;
    const digest = recovery ? "recovery:" + digestFor("recovery", newCode) : (assisted ? "admin:" : "") + digestFor(oldCode, newCode);
    const challenge = { userId, digest, expiresAt: new Date(now + 15 * 60_000) };
    // A concurrent request cannot replace a newly issued pair during the cooldown.
    const issued = await prisma.$transaction(async tx => {
      await tx.loginEmailChallenge.deleteMany({
        where: { userId, createdAt: { lte: new Date(now - 60_000) } },
      });
      const result = await tx.loginEmailChallenge.createMany({ data: [challenge], skipDuplicates: true });
      if (assisted && result.count) await writeAuditRecord(tx, {
        actorUserId: actorId, tenantId, moduleKey: "account", action: recovery ? "account.email_recovery_requested" : "account.email_change_requested",
        entityType: "User", entityId: userId,
      });
      return result;
    });
    if (!issued.count) return fail("Bitte warte eine Minute vor einer neuen Anfrage.", 429);
    try {
      const base = resolveSecurityLinkBaseUrl().origin;
      if (!recovery) await sendMail({ to: user.email, ...loginEmailCode(oldCode, "current", base, assisted) });
      await sendMail({ to: data.email, ...loginEmailCode(newCode, "new", base, assisted, recovery) });
    } catch {
      await pending.deleteMany({ where: { userId, digest } });
      return fail("Versand fehlgeschlagen. Bitte erneut versuchen.", 503);
    }
    return NextResponse.json({ sent: true });
  }

  const challenge = await pending.findUnique({ where: { userId } });
  if (!challenge || challenge.expiresAt <= new Date() || challenge.attempts >= 5) return expired();
  const where = { userId, digest: challenge.digest, attempts: { lt: 5 }, expiresAt: { gt: new Date() } };
  // The stored challenge decides which evidence is required. A client cannot downgrade an existing request.
  const recovery = challenge.digest.startsWith("recovery:");
  if (recovery !== (data.action === "recover")) return fail("Bitte wähle die Bestätigungsart aus deiner E-Mail.");
  const assisted = recovery || challenge.digest.startsWith("admin:");
  const supplied = data.action === "recover"
    ? "recovery:" + digestFor("recovery", data.newCode)
    : (assisted ? "admin:" : "") + digestFor(data.oldCode, data.newCode);
  const validPassword = !assisted || (data.currentPassword && await verifyPassword(data.currentPassword, user.passwordHash));
  if (!validPassword || challenge.digest.length !== supplied.length || !timingSafeEqual(Buffer.from(challenge.digest), Buffer.from(supplied))) {
    await pending.updateMany({ where, data: { attempts: { increment: 1 } } });
    return challenge.attempts >= 4 ? expired() : fail(recovery ? "Prüfe Passwort, neue Adresse und Code." : assisted ? "Prüfe Passwort, neue Adresse und beide Codes." : "Die Codes stimmen nicht. Bitte prüfe beide Postfächer.");
  }

  try {
    const changed = await prisma.$transaction(async tx => {
      const claimed = await tx.loginEmailChallenge.deleteMany({ where });
      if (!claimed.count) return false;
      // The existing session invalidation timestamp also covers login changes.
      await tx.user.update({
        where: { id: userId, email: user.email, isActive: true,
          passwordHash: user.passwordHash, passwordChangedAt: user.passwordChangedAt },
        data: { email: data.email, passwordChangedAt: new Date() },
      });
      await tx.passwordResetToken.deleteMany({ where: { userId } });
      await writeAuditRecord(tx, {
        actorUserId: userId, moduleKey: "account", action: "account.email_changed",
        entityType: "User", entityId: userId,
        metadataJson: { assisted, recovery, bothInboxesVerified: !recovery, priorSessionsInvalidated: true },
      });
      return true;
    });
    return changed ? NextResponse.json({ changed: true }) : expired();
  } catch (error) {
    if (error instanceof Error && "code" in error) {
      if (error.code === "P2002") return unavailable();
      if (error.code === "P2025") return expired();
    }
    return fail("Änderung fehlgeschlagen. Bitte erneut versuchen.", 500);
  }
}
