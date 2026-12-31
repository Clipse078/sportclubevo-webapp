// @vitest-environment jsdom
import { Editor } from "@tiptap/react";
import { describe, expect, it } from "vitest";
import { buildSceWritingExtensions } from "@/lib/sce-writing/sce-writing-extensions";
import { buildSceWritingEditorProps } from "@/lib/sce-writing/sce-writing-editor-props";
import { buildSceWritingCollaborationExtensions } from "@/lib/sce-writing/sce-writing-collaboration";
import { Y } from "@/lib/tenant-documentation/tenant-doc-yjs-client";

describe("shared writing runtime dependency compatibility", () => {
  it("uses the actual task editor to persist formatting, links and sanitized pasted HTML", () => {
    const host = document.createElement("div");
    document.body.append(host);
    const editor = new Editor({
      element: host,
      extensions: buildSceWritingExtensions({ profile: "task", placeholder: "Task" }),
      editorProps: buildSceWritingEditorProps({ prosemirrorClassName: "test-editor" }),
      content: "<p>Fixture</p>",
    });
    try {
      expect(editor.commands.setTextSelection({ from: 1, to: 8 })).toBe(true);
      expect(editor.commands.toggleBold()).toBe(true);
      expect(editor.commands.setLink({ href: "https://fixture.example.test/task" })).toBe(true);
      expect(editor.getJSON().content?.[0]?.content?.[0]).toMatchObject({
        text: "Fixture",
        marks: expect.arrayContaining([
          { type: "bold" },
          expect.objectContaining({ type: "link", attrs: expect.objectContaining({
            href: "https://fixture.example.test/task",
          }) }),
        ]),
      });
      const props = buildSceWritingEditorProps({ prosemirrorClassName: "test-editor" });
      const html = '<style>.MsoNormal{color:red}</style><!-- fixture --><p class="MsoNormal"><em>Pasted</em></p>';
      const cleaned = props.transformPastedHTML?.(html, editor.view);
      expect(cleaned).toBe("<p><em>Pasted</em></p>");
      expect(editor.commands.setContent(cleaned ?? "")).toBe(true);
      expect(editor.getJSON().content?.[0]?.content?.[0]).toMatchObject({
        text: "Pasted", marks: [{ type: "italic" }],
      });
      expect(host.querySelector(".test-editor em")?.textContent).toBe("Pasted");
    } finally {
      editor.destroy();
      host.remove();
    }
  });

  it("round-trips actual documentation edits through two Yjs documents and shared extensions", () => {
    const first = new Y.Doc();
    const second = new Y.Doc();
    const hosts = [document.createElement("div"), document.createElement("div")];
    document.body.append(...hosts);
    const mount = (doc: Y.Doc, host: HTMLElement) => new Editor({
      element: host,
      extensions: [
        ...buildSceWritingExtensions({ profile: "documentation", placeholder: "Document" }),
        ...buildSceWritingCollaborationExtensions({ document: doc, field: "fixture" }),
      ],
    });
    let a: Editor | undefined;
    let b: Editor | undefined;
    try {
      a = mount(first, hosts[0]);
      expect(a.commands.setContent("<h2>Meeting notes</h2><p>First entry</p>")).toBe(true);
      Y.applyUpdate(second, Y.encodeStateAsUpdate(first));
      b = mount(second, hosts[1]);
      expect(b.getJSON()).toEqual(a.getJSON());
      expect(b.commands.setContent("<h2>Meeting notes</h2><p>Second revision</p>")).toBe(true);
      Y.applyUpdate(first, Y.encodeStateAsUpdate(second, Y.encodeStateVector(first)));
      expect(a.getJSON()).toEqual(b.getJSON());
      expect(a.getText()).toContain("Second revision");
      expect(hosts[0].querySelector("h2")?.textContent).toBe("Meeting notes");
    } finally {
      b?.destroy();
      a?.destroy();
      first.destroy();
      second.destroy();
      hosts.forEach(host => host.remove());
    }
  });
});
