import { describe, expect, it } from "vitest";
import { buildEmailReplyHeaders } from "@/lib/email/reply-headers";

describe("bounded validated reply headers", () => {
  it("omits headers without a single valid direct parent", () => {
    for (const inReplyTo of [null, "", "subject-fallback:example", "<a@b.ch>\r\nBcc: a@b.ch", "<a@b.ch> <c@d.ch>", "<a@b.ch", "a@b.ch>", "<a..b@example.com>", "<a,b@example.com>", "<a@example..com>", "a@b@c", "x".repeat(251) + "@example.com"]) {
      expect(buildEmailReplyHeaders({ inReplyTo, references: ["<root@example.com>"] })).toBeUndefined();
    }
    expect(buildEmailReplyHeaders(undefined)).toBeUndefined();
  });
  it("bounds references and keeps the direct parent last", () => {
    const refs = Array.from({ length: 40 }, (_, i) => `<${i}${"x".repeat(200)}@example.com>`);
    const headers = buildEmailReplyHeaders({ inReplyTo: "parent@example.com", references: [...refs, "bad\nvalue", "<parent@example.com>"] });
    expect(headers?.["In-Reply-To"]).toBe("<parent@example.com>");
    expect(headers?.References.length).toBeLessThanOrEqual(900);
    expect(headers?.References.endsWith("<parent@example.com>")).toBe(true);
    expect(headers?.References).not.toContain("bad");
    expect(headers?.References).toContain(refs[39]);
  });
});
