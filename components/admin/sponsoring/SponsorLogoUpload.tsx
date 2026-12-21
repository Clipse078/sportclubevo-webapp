"use client";

import { useRef, useState, type DragEvent } from "react";
import { useRouter } from "next/navigation";
import { SponsorMark } from "./SponsorMark";
import { Button } from "@/components/ui/Button";
import { ALLOWED_LOGO_UPLOAD_MIME_TYPES, validateLogoUploadFile } from "@/lib/assets/validation";

type Props = { organisationId: string; name: string; logoUrl: string | null; canManage: boolean };

export function SponsorLogoUpload({ organisationId, name, logoUrl, canManage }: Props) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(files: FileList) {
    if (busy.current || !files.length) return;
    if (files.length !== 1) {
      setError("Bitte genau eine Bilddatei auswählen.");
      return;
    }
    const file = files[0];
    const validation = validateLogoUploadFile(file);
    if (!validation.ok) {
      setError(validation.error);
      return;
    }
    busy.current = true;
    setUploading(true);
    setError(null);
    try {
      const form = new FormData();
      form.set("file", file);
      const response = await fetch(`/api/sponsoring/organisations/${encodeURIComponent(organisationId)}/logo`, {
        method: "POST", body: form,
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        setError(body?.error ?? "Logo konnte nicht hochgeladen werden.");
        return;
      }
      router.refresh();
    } catch {
      setError("Netzwerkfehler beim Upload.");
    } finally {
      busy.current = false;
      setUploading(false);
    }
  }

  function drop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    void upload(event.dataTransfer.files);
  }

  if (!canManage) return <SponsorMark logoUrl={logoUrl} name={name} />;

  return (
    <div className="min-w-0 space-y-2">
      <div
        onDrop={drop}
        onDragOver={(event) => { event.preventDefault(); setDragging(!busy.current); }}
        onDragLeave={() => setDragging(false)}
        className={`flex flex-wrap items-center gap-3 rounded-lg border p-1 ${dragging ? "border-[var(--tenant-primary)] bg-[var(--surface-2)]" : "border-transparent"}`}
        aria-busy={uploading}
      >
        <SponsorMark logoUrl={logoUrl} name={name} />
        <div className="flex min-w-0 flex-1 basis-44 flex-wrap items-center gap-2">
          <p className="min-w-0 flex-1 basis-36 text-xs leading-relaxed text-[var(--text-2)]">Logo hier ablegen · PNG, JPEG oder WebP · max. 2 MB</p>
          <Button type="button" variant="secondary" onClick={() => input.current?.click()} disabled={uploading}>
            {uploading ? "Logo wird hochgeladen…" : logoUrl ? "Logo ersetzen" : "Logo auswählen"}
          </Button>
        </div>
        <input
          ref={input}
          type="file"
          hidden
          accept={ALLOWED_LOGO_UPLOAD_MIME_TYPES.join(",")}
          onChange={(event) => {
            if (event.currentTarget.files) void upload(event.currentTarget.files);
            event.currentTarget.value = "";
          }}
        />
      </div>
      {error ? <p role="alert" className="text-sm text-[var(--sce-danger)]">{error}</p> : null}
    </div>
  );
}
