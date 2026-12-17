"use client";

import { Bold, Italic, Link2, Minus, RemoveFormatting } from "lucide-react";
import { useEditor, useEditorState, EditorContent, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import Placeholder from "@tiptap/extension-placeholder";
import { useEffect, useRef, useState } from "react";
import { SignatureLogoUpload } from "./SignatureLogoUpload";
import type { PersonalSignatureContent } from "@/lib/communication/personal-signature/signature-content-types";
import { SignatureImageExtension } from "@/lib/communication/personal-signature/signature-image-tiptap-extension";
import { isAllowedSignatureLinkHref } from "@/lib/communication/personal-signature/signature-link-validation";

type Props = {
  value: PersonalSignatureContent | null;
  onChange: (value: PersonalSignatureContent) => void;
  onPending: (pending: boolean) => void;
  disabled?: boolean;
  inputId?: string;
};

function ToolbarButton({
  onClick,
  active,
  disabled,
  label,
  children,
}: {
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      aria-pressed={active}
      disabled={disabled}
      className={`flex h-11 min-w-11 items-center justify-center rounded-lg px-2 text-xs font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]
        ${active ? "bg-[var(--sce-primary)] text-white" : "text-[var(--text-2)] hover:bg-[var(--surface-2)]"}
        ${disabled ? "cursor-not-allowed opacity-40" : ""}`}
    >
      {children}
    </button>
  );
}

function EditorToolbar({
  editor,
  busy,
  linkDraft,
  setLinkDraft,
  onLinkPending,
}: {
  editor: Editor;
  busy: boolean;
  linkDraft: string | null;
  setLinkDraft: (value: string | null) => void;
  onLinkPending: (value: boolean) => void;
}) {
  const selection = useRef<{ from: number; to: number } | null>(null);
  const [invalid, setInvalid] = useState(false);
  const marks = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive("bold"),
      italic: current.isActive("italic"),
      link: current.isActive("link"),
    }),
  });
  function editLink() {
    const { from, to } = editor.state.selection;
    selection.current = { from, to };
    const href = editor.getAttributes("link").href;
    setLinkDraft(typeof href === "string" ? href : "");
    setInvalid(false);
    onLinkPending(true);
  }

  function closeLink() {
    setLinkDraft(null);
    setInvalid(false);
    onLinkPending(false);
    requestAnimationFrame(() => {
      if (!editor.isDestroyed && editor.isEditable) editor.commands.focus();
    });
  }

  function applyLink(remove = false) {
    if (busy) return;
    const href = linkDraft?.trim() ?? "";
    if (!remove && !isAllowedSignatureLinkHref(href)) {
      setInvalid(true);
      return;
    }
    if (!selection.current) return;
    const chain = editor.chain().setTextSelection(selection.current).extendMarkRange("link");
    const attrs = { href, target: "_blank" };
    const insertAddress = selection.current.from === selection.current.to && !editor.isActive("link");
    const applied = remove
      ? chain.unsetLink().run()
      : insertAddress
        ? chain.insertContent({ type: "text", text: href, marks: [{ type: "link", attrs }] }).run()
        : chain.setLink(attrs).run();
    if (applied) closeLink();
    else setInvalid(true);
  }

  if (linkDraft !== null) {
    return (
      <div className="space-y-2 border-b border-[var(--border)] bg-[var(--surface-2)] p-3 text-sm"
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.stopPropagation();
            closeLink();
          }
        }}>
        <label className="block font-medium">
          Link-Adresse
          <input autoFocus inputMode="url" maxLength={2048} value={linkDraft} disabled={busy}
            aria-invalid={invalid} className="fca-input mt-1 w-full" placeholder="https://"
            onChange={(event) => { setLinkDraft(event.target.value); setInvalid(false); }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                applyLink();
              }
            }} />
        </label>
        {invalid && <p role="alert" className="text-red-700">Bitte eine gültige Webadresse, mailto: oder tel: eingeben.</p>}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" disabled={busy || !linkDraft.trim()} onClick={() => applyLink()}
            className="min-h-11 rounded-lg bg-[var(--sce-primary)] px-3 font-semibold text-white disabled:opacity-60">Übernehmen</button>
          <button type="button" className="min-h-11 px-2" onClick={closeLink}>Abbrechen</button>
          {marks.link && <button type="button" className="min-h-11 px-2 text-red-700" disabled={busy}
            onClick={() => applyLink(true)}>Link entfernen</button>}
        </div>
      </div>
    );
  }


  return (
    <div
      className="flex flex-wrap gap-1 border-b border-[var(--border)] bg-[var(--surface-2)]/60 px-2 py-2"
      role="toolbar"
      aria-label="Signatur formatieren"
    >
      <ToolbarButton
        label="Fett"
        active={marks.bold}
        disabled={busy}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <Bold size={17} aria-hidden />
      </ToolbarButton>
      <ToolbarButton
        label="Kursiv"
        active={marks.italic}
        disabled={busy}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <Italic size={17} aria-hidden />
      </ToolbarButton>
      <ToolbarButton label="Link einfügen" active={marks.link} disabled={busy} onClick={editLink}>
        <Link2 size={17} aria-hidden />
      </ToolbarButton>
      <ToolbarButton
        label="Trennlinie"
        disabled={busy}
        onClick={() => editor.chain().focus().setHorizontalRule().run()}
      >
        <Minus size={17} aria-hidden />
      </ToolbarButton>
      <ToolbarButton
        label="Formatierung entfernen"
        disabled={busy}
        onClick={() => editor.chain().focus().clearNodes().unsetAllMarks().run()}
      >
        <RemoveFormatting size={17} aria-hidden />
      </ToolbarButton>
    </div>
  );
}

export function PersonalSignatureEditor({ value, onChange, disabled, inputId, onPending }: Props) {
  const [linkDraft, setLinkDraft] = useState<string | null>(null);
  const [imagePending, setImagePending] = useState(false);
  const editor = useEditor({
    immediatelyRender: false,
    editable: !disabled && linkDraft === null && !imagePending,
    extensions: [
      StarterKit.configure({
        link: false,
        heading: false,
        bulletList: false,
        orderedList: false,
        blockquote: false,
        codeBlock: false,
        code: false,
      }),
      Link.configure({ openOnClick: false, autolink: false }),
      Placeholder.configure({
        placeholder:
          "Freundliche Grüsse\nVorname Nachname\nFunktion · Verein",
      }),
      SignatureImageExtension,
    ],
    content: value ?? { type: "doc", version: 1, content: [{ type: "paragraph" }] },
    onUpdate: ({ editor: ed }) => {
      const json = ed.getJSON();
      onChange({
        type: "doc",
        version: 1,
        content: (json.content ?? []) as PersonalSignatureContent["content"],
      });
    },
    editorProps: {
      attributes: {
        ...(inputId ? { id: inputId } : {}),
        class:
          "prose prose-sm max-w-none px-3 py-2 text-sm min-h-[120px] focus:outline-none",
        "aria-label": "Signatur bearbeiten",
      },
    },
  });

  useEffect(() => {
    if (!editor || !value) return;
    const current = JSON.stringify(editor.getJSON().content);
    const next = JSON.stringify(value.content);
    if (current !== next) {
      editor.commands.setContent(value, { emitUpdate: false });
    }
  }, [editor, value]);

  if (!editor) return null;

  return (
    <div className="overflow-hidden rounded-lg border border-[var(--border)]">
      <EditorToolbar editor={editor} busy={Boolean(disabled) || imagePending}
        linkDraft={linkDraft} setLinkDraft={setLinkDraft} onLinkPending={onPending} />
      <EditorContent editor={editor} />
      <SignatureLogoUpload
        disabled={Boolean(disabled) || linkDraft !== null}
        imageCount={value?.content.filter((node) => node.type === "signatureImage").length ?? 0}
        onPending={(pending) => { setImagePending(pending); onPending(pending); }}
        onInsert={(attrs) => !editor.isDestroyed && editor.chain().focus().insertSignatureImage(attrs).run()}
      />
    </div>
  );
}
