"use client";

import { useEffect, useState } from "react";
import { uploadWorkspaceFile } from "@/lib/workspace/upload-client";
import { DocumentUploadField } from "./DocumentUploadField";

type Folder = { id: string; name: string };
type Reference = { documentId: string; workspaceDocumentVersionId: string };
type Item = { file: File; reference?: Reference };

export function RecordDocumentUpload({ onLink, disabled = false }: {
  onLink: (reference: Reference) => Promise<void>;
  disabled?: boolean;
}) {
  const [queue, setQueue] = useState<Item[]>([]);
  const [path, setPath] = useState<Folder[]>([]);
  const [folders, setFolders] = useState<Folder[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const folderId = path.at(-1)?.id;
  const active = queue.length > 0;
  const locked = busy || disabled;
  useEffect(() => {
    if (!active) return;
    const request = new AbortController();
    setFolders(null);
    fetch("/api/workspace/folders?upload=1&parentId=" + encodeURIComponent(folderId ?? ""), {
      signal: request.signal, cache: "no-store",
    }).then(async response => {
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!request.signal.aborted) setFolders(data.folders);
    }).catch(() => {
      if (!request.signal.aborted) setError("Ordner nicht verfügbar. Bitte Workspace-Berechtigung prüfen.");
    });
    return () => request.abort();
  }, [active, folderId]);

  async function save() {
    if (locked || !folderId) return;
    setBusy(true);
    setError("");
    try {
      for (const [index, item] of queue.entries()) {
        let reference = item.reference;
        setMessage(item.file.name + " · " + (index + 1) + "/" + queue.length);
        if (!reference) {
          const { document } = await uploadWorkspaceFile({ file: item.file, folderId });
          if (!document?.currentVersionId) {
            setQueue(queue.slice(index + 1));
            throw new Error("Version fehlt. Bitte die Datei im Workspace prüfen und manuell verknüpfen.");
          }
          reference = { documentId: document.id, workspaceDocumentVersionId: document.currentVersionId };
          setQueue([{ ...item, reference }, ...queue.slice(index + 1)]);
        }
        try {
          await onLink(reference);
        } catch {
          throw new Error("Im Workspace gespeichert. Verknüpfung fehlgeschlagen. Bitte nach Freigabe erneut verknüpfen.");
        }
        setQueue(queue.slice(index + 1));
      }
      setMessage("Dateien hochgeladen und verknüpft.");
      setPath([]);
    } catch (cause) {
      setMessage("");
      setError(cause instanceof Error ? cause.message : "Upload fehlgeschlagen.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="my-3 space-y-2 text-sm">
    <DocumentUploadField label="Dateien hochladen" hint="Hier ablegen oder vom Gerät auswählen"
      count={queue.length} bytes={queue.reduce((sum, item) => sum + item.file.size, 0)}
      maxFiles={10} disabled={locked || queue.length >= 10}>
      <input type="file" multiple disabled={locked || queue.length >= 10} aria-label="Dateien auswählen"
        onChange={event => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          if (files.length + queue.length > 10) return setError("Bitte höchstens 10 Dateien auswählen.");
          setError(""); setMessage("");
          setQueue(previous => [...previous, ...files.map(file => ({ file }))]);
        }}/>
    </DocumentUploadField>
    {active && <fieldset disabled={locked} className="min-w-0 space-y-2">
      {queue.map(({file, reference}, index) => <div key={index} className="flex items-center justify-between gap-2">
        <span className="[overflow-wrap:anywhere]">{file.name}{reference && " · gespeichert"}</span>
        <button type="button" className="min-h-10 underline" onClick={() => {
          setQueue(queue.filter((_, i) => i !== index)); setError("");
          if (queue.length === 1) setPath([]);
        }}>Entfernen</button>
      </div>)}
      <p>Ablage · Workspace {path.map(folder => " / " + folder.name).join("")}</p>
      <select aria-label="Zielordner" value="" disabled={!folders || !!queue[0]?.reference}
        className="min-h-11 w-full rounded-lg border bg-[var(--surface)] px-2"
        onChange={event => {
          const selected = folders?.find(folder => folder.id === event.target.value);
          setError(""); setFolders(null);
          setPath(selected ? [...path, selected] : path.slice(0,-1));
        }}>
        <option disabled value="">{folderId ? "Unterordner wählen (optional)" : "Zielordner wählen"}</option>
        {folderId && <option value="..">Eine Ebene zurück</option>}
        {folders?.map(folder => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
      </select>
      {!folderId && folders?.length === 0 && <p>Keine Zielordner verfügbar.</p>}
      <p className="text-xs">Es gelten die Zugriffsrechte des gewählten Workspace-Ordners.</p>
      <button type="button" disabled={!folderId} onClick={save}
        className="min-h-11 rounded-lg bg-[var(--sce-primary)] px-4 text-white disabled:opacity-50">
        {queue[0]?.reference ? "Verknüpfung erneut versuchen" : "Hochladen und verknüpfen"}
      </button>
    </fieldset>}
    {error && <p role="alert">{error}</p>}
    {message && <p role="status">{message}</p>}
  </div>;
}
