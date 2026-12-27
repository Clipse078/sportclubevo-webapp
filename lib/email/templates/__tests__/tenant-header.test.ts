import { describe, expect, it } from "vitest";
import { tenantEmailHeader } from "../tenant-header";

const brand = { wordmark: "https://sce.test/sce.png", name: "FC <Test>" };
describe("shared tenant header", () => {
  it("puts the club crest and escaped name first, with a smaller SCE wordmark", () => {
    const html = tenantEmailHeader({ ...brand, crest: "/club.png" });
    expect(html).toMatch(/https:\/\/sce\.test\/club.png[\s\S]+FC &lt;Test&gt;[\s\S]+align="right"[\s\S]+sce\.png/);
    expect(html).toContain('alt="SportClubEvo" width="108"');
  });
  it("uses only the platform wordmark when the tenant name and crest are absent", () => {
    const html = tenantEmailHeader({ name: "", wordmark: brand.wordmark });
    expect(html.match(/<img /g)).toHaveLength(1);
    expect(html).toContain(brand.wordmark);
  });
  it.each([null, "javascript:alert(1)", "https://user:secret@example.test/crest"])("keeps the club name without unsafe artwork (%s)", crest => {
    const html = tenantEmailHeader({ ...brand, crest });
    expect(html.match(/<img /g)).toHaveLength(1);
    expect(html).toContain("FC &lt;Test&gt;");
  });
});
