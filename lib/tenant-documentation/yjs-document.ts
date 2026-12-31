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
  // Match the Y/ProseMirror shape so restored drafts retain links, headings,
  // list structure and inline marks rather than collapsing them to plain text.
  function convert(node: unknown): Y.XmlElement | Y.XmlText | null {
    if (!node || typeof node !== "object") return null;
    const value = node as {type?:string;text?:string;attrs?:Record<string,unknown>;marks?:Array<{type:string;attrs?:Record<string,unknown>}>;content?:unknown[]};
    if (value.type === "text" && value.text) {
      const text = new Y.XmlText();
      text.insert(0,value.text,Object.fromEntries((value.marks??[]).map(mark=>[mark.type,mark.attrs??{}])));
      return text;
    }
    if (!value.type || !["paragraph","heading","bulletList","orderedList","listItem","hardBreak"].includes(value.type)) return null;
    const element = new Y.XmlElement(value.type);
    for (const [key, attribute] of Object.entries(value.attrs??{})) {
      if (attribute != null) element.setAttribute(key, attribute as string);
    }
    const children = (value.content??[]).map(convert).filter((child):child is Y.XmlElement|Y.XmlText=>child!==null);
    if(children.length)element.insert(0,children);
    return element;
  }
  const nodes=content.content.map(convert).filter((node):node is Y.XmlElement|Y.XmlText=>node!==null);
  fragment.insert(0,nodes.length?nodes:[new Y.XmlElement("paragraph")]);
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
  // Yjs is the canonical merged state. Use deltas, never XmlText.toString()
  // (which serializes rich marks as tags). Preserve each block and inline mark.
  function read(node: Y.XmlElement | Y.XmlText): Record<string,unknown>[] {
    if (node instanceof Y.XmlText) {
      return node.toDelta().flatMap((delta:{insert:unknown;attributes?:Record<string,unknown>})=>{
        if (typeof delta.insert!=="string" || !delta.insert) return [];
        const marks=Object.entries(delta.attributes??{}).map(([key,attrs])=>({
          type:key.split("--")[0],...(attrs&&typeof attrs==="object"&&Object.keys(attrs).length?{attrs}:{}),
        }));
        return [{type:"text",text:delta.insert,...(marks.length?{marks}:{})}];
      });
    }
    const attrs=node.getAttributes();
    const children=node.toArray().flatMap(child=>child instanceof Y.XmlElement||child instanceof Y.XmlText?read(child):[]);
    return [{type:node.nodeName,...(Object.keys(attrs).length?{attrs}:{}),...(children.length?{content:children}:{})}];
  }
  const content=fragment.toArray().flatMap(node=>node instanceof Y.XmlElement||node instanceof Y.XmlText?read(node):[]);
  return {type:"doc",content:content.length?content:[{type:"paragraph",content:[{type:"text",text:" "}]}]} as RichTextValue;
}
