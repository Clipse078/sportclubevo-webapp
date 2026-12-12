import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "../change-email/route";

const m = vi.hoisted(() => ({
  auth: vi.fn(), send: vi.fn(), password: vi.fn(), audit: vi.fn(), limit: vi.fn(),
  user: { findUnique: vi.fn(), findFirst: vi.fn(), update: vi.fn() },
  pending: { deleteMany: vi.fn(), createMany: vi.fn(), findUnique: vi.fn(), updateMany: vi.fn() },
  reset: { deleteMany: vi.fn() },
}));
vi.mock("@/auth", () => ({ auth: m.auth }));
vi.mock("@/lib/db/prisma", () => {
  const tx = { loginEmailChallenge: m.pending, user: m.user, passwordResetToken: m.reset };
  return { prisma: { ...tx, $transaction: (run: (client: typeof tx) => unknown) => run(tx) } };
});
vi.mock("@/lib/email/mailer", () => ({ sendMail: m.send }));
vi.mock("@/lib/auth/password", () => ({ verifyPassword: m.password }));
vi.mock("@/lib/audit/audit-record", () => ({ writeAuditRecord: m.audit }));
vi.mock("@/lib/security/abuse-policy", () => ({ checkApplicationRateLimit: m.limit }));
vi.mock("@/lib/server/security-link-url", () => ({
  resolveSecurityLinkBaseUrl: () => new URL("https://sce.example.org"),
}));

const email = "new@example.org";
const request = { action: "request", currentPassword: "fixture", email: " NEW@example.org " };
const user = { email: "old@example.org", passwordHash: "hash", passwordChangedAt: null, isActive: true };

function post(data: object, site = "same-origin") {
  return POST(new Request("https://sce.example.org/api/account/change-email", {
    method: "POST", headers: { "content-type": "application/json", "sec-fetch-site": site },
    body: JSON.stringify(data),
  }));
}

async function issue() {
  expect((await post(request)).status).toBe(200);
  const [oldCode, newCode] = m.send.mock.calls.map(([msg]) => msg.text.match(/\b\d{8}\b/)[0]);
  const challenge = m.pending.createMany.mock.calls[0][0].data[0];
  expect(challenge).toEqual({ userId: "u", digest: expect.stringMatching(/^[a-f0-9]{64}$/), expiresAt: expect.any(Date) });
  m.pending.findUnique.mockResolvedValue({ ...challenge, attempts: 0 });
  return { action: "confirm", email, oldCode, newCode };
}

describe("verified login email", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    m.auth.mockResolvedValue({ user: { id: "u" } });
    m.user.findUnique.mockResolvedValue(user);
    m.password.mockResolvedValue(true);
    m.limit.mockReturnValue({ allowed: true });
    m.pending.createMany.mockResolvedValue({ count: 1 });
    m.pending.deleteMany.mockResolvedValue({ count: 1 });
  });

  it("delivers separate codes and only commits after both proofs", async () => {
    const proof = await issue();
    expect(m.send.mock.calls.map(([msg]) => msg.to)).toEqual([user.email, email]);
    expect(proof.oldCode).not.toBe(proof.newCode);
    expect(m.user.update).not.toHaveBeenCalled();
    expect((await post(proof)).status).toBe(200);
    expect(m.user.update).toHaveBeenCalledWith({
      where: { id: "u", ...user }, data: { email, passwordChangedAt: expect.any(Date) },
    });
    expect(m.reset.deleteMany).toHaveBeenCalledWith({ where: { userId: "u" } });
    expect(m.audit).toHaveBeenCalledOnce();
    m.pending.findUnique.mockResolvedValue(null);
    expect((await post(proof)).status).toBe(410);
    expect(m.user.update).toHaveBeenCalledOnce();
  });

  it("rejects no session, impersonation, cross-site requests and incorrect password", async () => {
    m.auth.mockResolvedValueOnce(null).mockResolvedValueOnce({ user: { id: "u", isImpersonating: true } });
    expect((await post(request)).status).toBe(401);
    expect((await post(request)).status).toBe(403);
    expect((await post(request, "cross-site")).status).toBe(403);
    m.password.mockResolvedValue(false);
    expect((await post(request)).status).toBe(400);
    expect(m.send).not.toHaveBeenCalled();
  });

  it("checks format, collisions, cooldown and rate limits", async () => {
    expect((await post({ ...request, email: "x" })).status).toBe(400);
    expect((await post({ ...request, email: user.email })).status).toBe(400);
    m.user.findFirst.mockResolvedValueOnce({ id: "taken" });
    expect((await post(request)).status).toBe(409);
    m.pending.createMany.mockResolvedValueOnce({ count: 0 });
    expect((await post(request)).status).toBe(429);
    m.limit.mockReturnValue({ allowed: false });
    expect((await post(request)).status).toBe(429);
    expect(m.send).not.toHaveBeenCalled();
  });

  it("invalidates both codes after partial delivery", async () => {
    m.send.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error());
    expect((await post(request)).status).toBe(503);
    expect(m.pending.deleteMany).toHaveBeenLastCalledWith({
      where: { userId: "u", digest: m.pending.createMany.mock.calls[0][0].data[0].digest },
    });
    expect(m.user.update).not.toHaveBeenCalled();
  });

  it("binds proofs to their address, inbox order and credential version", async () => {
    const proof = await issue();
    expect((await post({ ...proof, email: "other@example.org" })).status).toBe(400);
    expect((await post({ ...proof, oldCode: proof.newCode })).status).toBe(400);
    m.user.findUnique.mockResolvedValue({ ...user, passwordHash: "changed" });
    expect((await post(proof)).status).toBe(400);
    expect(m.pending.updateMany).toHaveBeenCalledTimes(3);
    expect(m.user.update).not.toHaveBeenCalled();
  });

  it("rejects expiry, exhausted attempts and concurrent consumption", async () => {
    const proof = await issue();
    m.pending.findUnique.mockResolvedValueOnce({ expiresAt: new Date(0) })
      .mockResolvedValueOnce({ attempts: 5, expiresAt: new Date(Date.now() + 30000) });
    expect((await post(proof)).status).toBe(410);
    expect((await post(proof)).status).toBe(410);
    m.pending.deleteMany.mockResolvedValueOnce({ count: 0 });
    expect((await post(proof)).status).toBe(410);
    expect(m.user.update).not.toHaveBeenCalled();
  });

  it("cancels only the current user's pending change", async () => {
    expect((await post({ action: "cancel" })).status).toBe(200);
    expect(m.pending.deleteMany).toHaveBeenCalledWith({ where: { userId: "u" } });
    expect(m.user.update).not.toHaveBeenCalled();
  });
});
