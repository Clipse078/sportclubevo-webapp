import { describe, expect, it } from "vitest";
import { tenantEmailHeader } from "../tenant-header";

const brand = { wordmark: "https://sce.test/sce.png", name: "FC <Test>" };
describe("shared tenant header", () => {
  it("places the SCE wordmark before the escaped name and absolute club crest", () => {
    const html = tenantEmailHeader({ ...brand, crest: "/club.png" });
    expect(html).toMatch(/align="left".*sce\.png[\s\S]+align="right".*FC &lt;Test&gt;[\s\S]+https:\/\/sce\.test\/club.png/);
  });
  it.each([null, "javascript:alert(1)", "https://user:secret@example.test/crest"])("keeps the club name without unsafe artwork (%s)", crest => {
    const html = tenantEmailHeader({ ...brand, crest });
    expect(html.match(/<img /g)).toHaveLength(1);
    expect(html).toContain("FC &lt;Test&gt;");
  });
});
