"use client";

import { Bold, Italic, Link2, Minus, RemoveFormatting } from "lucide-react";
import { useEditor, useEditorState, EditorContent, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import Placeholder from "@tiptap/extension-placeholder";
import { useEffect } from "react";
import { SignatureLogoUpload } from "./SignatureLogoUpload";
import type { PersonalSignatureContent } from "@/lib/communication/personal-signature/signature-content-types";
import { SignatureImageExtension } from "@/lib/communication/personal-signature/signature-image-tiptap-extension";
import { isAllowedSignatureLinkHref } from "@/lib/communication/personal-signature/signature-link-validation";

type Props = {
  value: PersonalSignatureContent | null;
  onChange: (value: PersonalSignatureContent) => void;
  onImagePending: (pending: boolean) => void;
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
}: {
  editor: Editor;
  busy: boolean;
}) {
  const marks = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive("bold"),
      italic: current.isActive("italic"),
      link: current.isActive("link"),
    }),
  });
  const addLink = () => {
    const previous = editor.getAttributes("link").href as string | undefined;
    const href = window.prompt("Link-URL (https://, mailto:, tel:)", previous ?? "https://");
    if (href === null) return;
    if (!href.trim()) {
      editor.chain().focus().unsetLink().run();
      return;
    }
    if (!isAllowedSignatureLinkHref(href)) {
      window.alert("Dieser Link ist aus Sicherheitsgründen nicht erlaubt.");
      return;
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href: href.trim(), target: "_blank" }).run();
  };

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
      <ToolbarButton label="Link einfügen" active={marks.link} disabled={busy} onClick={addLink}>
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

export function PersonalSignatureEditor({ value, onChange, disabled, inputId, onImagePending }: Props) {
  const editor = useEditor({
    immediatelyRender: false,
    editable: !disabled,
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
      <EditorToolbar editor={editor} busy={Boolean(disabled)} />
      <EditorContent editor={editor} />
      <SignatureLogoUpload
        disabled={Boolean(disabled)}
        imageCount={value?.content.filter((node) => node.type === "signatureImage").length ?? 0}
        onPending={onImagePending}
        onInsert={(attrs) => !editor.isDestroyed && editor.chain().focus().insertSignatureImage(attrs).run()}
      />
    </div>
  );
}
