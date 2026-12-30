import * as Y from "yjs";
import { isRichTextValue, type RichTextValue } from "@/lib/cms/rich-text";
import { TENANT_DOC_YJS_FRAGMENT } from "@/lib/tenant-documentation/tenant-doc-yjs-fragment";

export { TENANT_DOC_YJS_FRAGMENT };

export function emptyYjsState(): Uint8Array {
  const doc = new Y.Doc();
  return Y.encodeStateAsUpdate(doc);
}

/** Create actual distinct collaborative paragraphs rather than a flattened single text block. */
export function yjsStateFromTemplateSections(sections: readonly string[]): Uint8Array {
  if (sections.length === 0) return emptyYjsState();
  const doc = new Y.Doc();
  const fragment = doc.getXmlFragment(TENANT_DOC_YJS_FRAGMENT);
  for (const section of sections) {
    const paragraph = new Y.XmlElement("paragraph");
    const text = new Y.XmlText();
    text.insert(0, section);
    paragraph.insert(0, [text]);
    fragment.insert(fragment.length, [paragraph]);
  }
  return Y.encodeStateAsUpdate(doc);
}

export function seedFragmentFromRichText(doc: Y.Doc, content: RichTextValue): void {
  const fragment = doc.getXmlFragment(TENANT_DOC_YJS_FRAGMENT);
  fragment.delete(0, fragment.length);
  const paragraph = new Y.XmlElement("paragraph");
  const text = richTextToPlainText(content) || " ";
  const textNode = new Y.XmlText();
  textNode.insert(0, text);
  paragraph.insert(0, [textNode]);
  fragment.insert(0, [paragraph]);
}

export function mergeYjsUpdate(
  existingState: Uint8Array | null | undefined,
  incomingUpdate: Uint8Array,
): Uint8Array {
  const doc = new Y.Doc();
  if (existingState && existingState.length > 0) {
    Y.applyUpdate(doc, existingState);
  }
  Y.applyUpdate(doc, incomingUpdate);
  return Y.encodeStateAsUpdate(doc);
}

export function diffYjsState(
  storedState: Uint8Array,
  clientStateVector: Uint8Array | null | undefined,
): Uint8Array {
  if (!clientStateVector || clientStateVector.length === 0) {
    return storedState;
  }
  const doc = new Y.Doc();
  Y.applyUpdate(doc, storedState);
  return Y.encodeStateAsUpdate(doc, clientStateVector);
}

export function richTextToPlainText(value: RichTextValue): string {
  if (!isRichTextValue(value)) return "";
  const parts: string[] = [];
  const walk = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    const record = node as Record<string, unknown>;
    if (record.type === "text" && typeof record.text === "string") {
      parts.push(record.text);
    }
    if (Array.isArray(record.content)) {
      for (const child of record.content) walk(child);
    }
  };
  for (const block of value.content) walk(block);
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

export function yjsStateToRichTextSnapshot(state: Uint8Array): RichTextValue {
  const doc = new Y.Doc();
  if (state.length > 0) {
    Y.applyUpdate(doc, state);
  }
  const fragment = doc.getXmlFragment(TENANT_DOC_YJS_FRAGMENT);
  const lines: string[] = [];
  fragment.forEach((node) => {
    if (node instanceof Y.XmlText) {
      lines.push(node.toString());
    } else if (node instanceof Y.XmlElement) {
      const inner: string[] = [];
      node.forEach((child) => {
        if (child instanceof Y.XmlText) inner.push(child.toString());
      });
      lines.push(inner.join(""));
    }
  });
  const body = lines.join("\n").trim() || " ";
  return {
    type: "doc",
    content: body.split("\n").map((line) => ({
      type: "paragraph" as const,
      content: [{ type: "text" as const, text: line }],
    })),
  };
}