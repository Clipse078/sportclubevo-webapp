"use client";

import { useRef, useState } from "react";
import { ImagePlus } from "lucide-react";
import type { SignatureImageAttrs } from "@/lib/communication/personal-signature/signature-image-tiptap-extension";
import {
  MAX_PERSONAL_SIGNATURE_IMAGES,
  MAX_PERSONAL_SIGNATURE_IMAGE_BYTES,
} from "@/lib/communication/personal-signature/personal-signature-constants";

type Props = {
  disabled: boolean;
  imageCount: number;
  onPending: (pending: boolean) => void;
  onInsert: (attrs: SignatureImageAttrs) => boolean;
};

export function SignatureLogoUpload({ disabled, imageCount, onPending, onInsert }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLButtonElement>(null);
  const submitting = useRef(false);
  const [file, setFile] = useState<File | null>(null);
  const [alt, setAlt] = useState("");
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [sending, setSending] = useState(false);
  const full = imageCount >= MAX_PERSONAL_SIGNATURE_IMAGES;
  const blocked = disabled || sending || full;

  function choose(files: FileList | null) {
    if (blocked || !files?.length) return;
    if (files.length !== 1) return setError("Bitte nur ein Logo auswählen.");
    const image = files[0];
    if (!/\.(png|jpe?g|webp|gif)$/i.test(image.name)) return setError("Bitte PNG, JPEG, WebP oder GIF auswählen.");
    if (!image.size || image.size > MAX_PERSONAL_SIGNATURE_IMAGE_BYTES) {
      return setError("Die Datei ist leer oder grösser als 512 KiB.");
    }
    setError("");
    setAlt(image.name.replace(/\.[^.]+$/, "").slice(0, 200));
    setFile(image);
    onPending(true);
  }

  function reset() {
    setFile(null);
    setAlt("");
    setError("");
    onPending(false);
  }

  function cancel() {
    if (submitting.current) return;
    reset();
    requestAnimationFrame(() => picker.current?.focus());
  }

  async function upload() {
    if (!file || blocked || !alt.trim() || submitting.current) return;
    submitting.current = true;
    setSending(true);
    setError("");
    try {
      const body = new FormData();
      body.append("file", file);
      const response = await fetch("/api/communication/personal-signature/image", { method: "POST", body });
      const data = await response.json();
      if (!response.ok || !data.attachmentId) {
        setError(data.message || "Logo konnte nicht hochgeladen werden.");
        return;
      }
      if (onInsert({ attachmentId: data.attachmentId, cidKey: data.cidKey ?? data.attachmentId, altText: alt.trim() })) {
        reset();
      } else {
        setError("Logo konnte nicht eingefügt werden.");
      }
    } catch {
      setError("Logo konnte nicht hochgeladen werden. Bitte erneut versuchen.");
    } finally {
      submitting.current = false;
      setSending(false);
    }
  }

  return (
    <div className="border-t border-[var(--border)] p-3" aria-busy={sending}>
      {file ? (
        <div className="space-y-3" onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.stopPropagation();
            cancel();
          }
        }}>
          <p className="truncate text-xs text-[var(--text-2)]">{file.name}</p>
          <label className="block text-sm font-medium">
            Alternativtext für das Logo
            <input autoFocus maxLength={200} className="fca-input mt-1 w-full" value={alt}
              disabled={sending || disabled} onChange={(event) => setAlt(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  void upload();
                }
              }} />
          </label>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <button type="button" className="min-h-11 rounded-lg bg-[var(--sce-primary)] px-3 font-semibold text-white disabled:opacity-60"
              disabled={blocked || !alt.trim()} onClick={() => void upload()}>
              {sending ? "Hochladen …" : "Logo einfügen"}
            </button>
            <button type="button" className="min-h-11 px-2" disabled={sending} onClick={cancel}>Abbrechen</button>
          </div>
        </div>
      ) : (
        <button type="button" ref={picker} aria-disabled={blocked}
          onClick={() => { if (!blocked) input.current?.click(); }}
          onDragOver={(event) => {
            if (!event.dataTransfer.types.includes("Files")) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = blocked ? "none" : "copy";
            setDragging(!blocked);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setDragging(false);
            choose(event.dataTransfer.files);
          }}
          className={`flex min-h-14 w-full flex-wrap items-center justify-center gap-x-2 rounded-xl border border-dashed p-2 text-sm focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] aria-disabled:opacity-60 [&>*]:pointer-events-none ${dragging ? "border-[var(--sce-primary)] bg-orange-50" : "border-[var(--border)] bg-[var(--surface-2)]"}`}>
          <ImagePlus size={17} aria-hidden className="text-[var(--sce-primary)]" />
          <span className="font-medium">{full ? "Maximale Anzahl Logos erreicht" : "Logo ablegen oder auswählen"}</span>
          <span className="text-xs text-[var(--text-2)]">PNG, JPEG, WebP, GIF · max. 512 KiB</span>
        </button>
      )}
      <input hidden ref={input} type="file" disabled={blocked} accept="image/png,image/jpeg,image/webp,image/gif"
        onChange={(event) => { choose(event.target.files); event.target.value = ""; }} />
      {error && <p role="alert" className="mt-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}
