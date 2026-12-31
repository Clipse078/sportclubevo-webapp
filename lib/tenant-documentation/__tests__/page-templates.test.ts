import { describe, expect, it } from "vitest";
import { DOCUMENTATION_PAGE_TEMPLATES, documentationTemplateSections, parseDocumentationPageTemplate } from "../page-templates";
import { yjsStateFromTemplateSections, yjsStateToRichTextSnapshot } from "../yjs-document";

describe("Documentation page templates", () => {
  it("accepts only known template identifiers and defaults to blank", () => {
    expect(parseDocumentationPageTemplate(undefined)).toBe("blank");
    expect(parseDocumentationPageTemplate("meeting")).toBe("meeting");
    expect(parseDocumentationPageTemplate("custom raw content")).toBeNull();
    expect(parseDocumentationPageTemplate({id:"meeting"})).toBeNull();
  });
  it("seeds each section as a separate actual collaborative paragraph", () => {
    for(const template of DOCUMENTATION_PAGE_TEMPLATES.filter(t=>t.id!=="blank")){
      const sections=documentationTemplateSections(template.id);
      const snapshot=yjsStateToRichTextSnapshot(yjsStateFromTemplateSections(sections));
      expect(snapshot.content.map(block => block.type === "paragraph" && block.content?.[0]?.type === "text" ? block.content[0].text : null)).toEqual(sections);
    }
  });
});
