"use client";

import Link from "next/link";
import { formatAttachmentSize } from "@/components/admin/communications/EmailAttachmentComposer";

export type CommunicationAttachmentListItem = {
  id: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  downloadAvailable: boolean;
  previewAvailable?: boolean;
  unavailableReason?: string;
};

export function CommunicationAttachmentList({
  attachments,
}: {
  attachments: CommunicationAttachmentListItem[];
}) {
  if (attachments.length === 0) return null;

  return (
    <ul className="mt-2 min-w-0 space-y-2 text-sm text-[var(--text-2)]" aria-label="Anhänge">
      {attachments.map((attachment) => (
        <li key={attachment.id} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2">
          <span className="min-w-0 flex-auto basis-44 [overflow-wrap:anywhere]">
            {attachment.filename} ({formatAttachmentSize(attachment.sizeBytes)})
          </span>
          {attachment.downloadAvailable ? (
            <>
              <Link
                href={`/api/communication/attachments/${encodeURIComponent(attachment.id)}/download`}
                className="inline-flex min-h-11 items-center rounded-lg font-semibold text-[var(--sce-primary)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] underline-offset-2 hover:underline"
              >
                Herunterladen
              </Link>
              {attachment.previewAvailable ? (
                <Link
                  href={`/api/communication/attachments/${encodeURIComponent(attachment.id)}/download?disposition=inline`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center rounded-lg font-semibold text-[var(--sce-primary)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)] underline-offset-2 hover:underline"
                >
                  Vorschau
                </Link>
              ) : null}
            </>
          ) : (
            <span className="min-w-0 text-[var(--muted)] [overflow-wrap:anywhere]">
              {attachment.unavailableReason ?? "Datei nicht verfügbar"}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}
