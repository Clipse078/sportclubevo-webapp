"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AccountAvatar } from "@/components/admin/shared/AccountAvatar";
import { Camera, Upload } from "lucide-react";
import { Button } from "@/components/ui/Button";

const formats = ["image/jpeg", "image/png", "image/webp"];
const centre = { zoom: 100, x: 50, y: 50 };

export function ProfilePhoto({ initialUrl, initials, name, club, personId }: {
  initialUrl: string | null;
  initials: string;
  name: string;
  club: string | null;
  personId: string;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [url, setUrl] = useState(initialUrl);
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null);
  const [crop, setCrop] = useState(centre);
  const [dragging, setDragging] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const canvas = preview.current;
    if (!photo || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const side = Math.min(photo.naturalWidth, photo.naturalHeight) * 100 / crop.zoom;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(photo, (photo.naturalWidth - side) * crop.x / 100,
      (photo.naturalHeight - side) * crop.y / 100, side, side, 0, 0, canvas.width, canvas.height);
  }, [photo, crop]);

  async function choose(files: FileList) {
    if (busy) return;
    setNotice("");
    setError("");
    if (files.length !== 1) return setError("Bitte genau ein Foto auswählen.");
    const file = files[0];
    if (!formats.includes(file.type)) return setError("Bitte ein JPG-, PNG- oder WebP-Bild auswählen.");
    if (file.size > 4 * 1024 * 1024) return setError("Das Foto darf höchstens 4 MB gross sein.");
    setBusy("Foto wird geprüft …");
    const src = URL.createObjectURL(file);
    try {
      const image = new window.Image();
      image.src = src;
      await image.decode();
      setCrop(centre);
      setPhoto(image);
      setConfirm(false);
    } catch {
      setError("Das Bild konnte nicht gelesen werden. Bitte ein anderes Foto wählen.");
    } finally {
      URL.revokeObjectURL(src);
      setBusy("");
    }
  }

  function close() {
    setConfirm(false);
    setError("");
    setPhoto(null);
    requestAnimationFrame(() => trigger.current?.focus());
  }

  async function save(remove: boolean) {
    if (busy) return;
    setError("");
    setNotice("");
    setBusy(remove ? "Foto wird entfernt …" : "Foto wird gespeichert …");
    try {
      let body: FormData | undefined;
      if (!remove) {
        const canvas = preview.current;
        if (!canvas) throw new Error();
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, "image/png"));
        if (!blob) throw new Error();
        body = new FormData();
        body.append("file", blob, "profil.png");
      }
      const res = await fetch("/api/account/profile-image", {
        method: remove ? "DELETE" : "POST", body, headers: { "X-Profile-Person": personId },
      });
      const data = await res.json();
      if (!res.ok || (!remove && !data.imageUrl)) {
        setError(data.error || "Änderung fehlgeschlagen. Bitte erneut versuchen.");
        return;
      }
      setUrl(remove ? null : data.imageUrl);
      close();
      setNotice(remove ? "Profilfoto entfernt." : "Profilfoto gespeichert.");
      router.refresh();
    } catch {
      setError("Änderung fehlgeschlagen. Bitte erneut versuchen.");
    } finally {
      setBusy("");
    }
  }

  return (
    <section onDragOver={e => {
        e.preventDefault();
        e.dataTransfer.dropEffect = busy ? "none" : "copy";
        setDragging(!busy);
      }} onDragLeave={e => {
        if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)) setDragging(false);
      }} onDrop={e => {
        e.preventDefault();
        setDragging(false);
        void choose(e.dataTransfer.files);
      }} aria-label="Profilfoto" className="grid min-w-0 items-center gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] [&>*:nth-child(n+4)]:col-span-full">
      <div className="flex min-w-0 items-center gap-4">
        <button type="button" aria-label="Profilfoto auswählen" disabled={!!busy}
          className="relative shrink-0 rounded-full focus-visible:outline-offset-4"
          onClick={() => input.current?.click()}>
          <AccountAvatar imageUrl={url} initials={initials} size={80} />
          <span className="absolute bottom-0 right-0 rounded-full border border-[var(--border)] bg-[var(--sce-surface-standard)] p-1.5 shadow-sm">
            <Camera size={16} aria-hidden />
          </span>
        </button>
        <div className="min-w-0 [overflow-wrap:anywhere]">
          <h2 className="text-lg font-semibold tracking-tight">{name}</h2>
          <p className="text-sm text-[var(--muted)]">{club || "Vereinsprofil"}</p>
        </div>
      </div>
      <input ref={input} type="file" hidden accept={formats.join(",")}
        onChange={e => {
          if (e.currentTarget.files?.length) void choose(e.currentTarget.files);
          e.currentTarget.value = "";
        }} />
      <div>
        <button type="button" ref={trigger} disabled={!!busy} onClick={() => input.current?.click()}
          className={`flex min-h-20 w-full flex-wrap items-center justify-center gap-3 rounded-xl border border-dashed bg-[var(--surface-2)] px-2 py-3 text-sm transition-colors hover:border-[var(--sce-primary)] ${dragging ? "border-[var(--sce-color-accent-primary)] ring-2 ring-[var(--sce-primary)]" : "border-[var(--border-strong)]"}`}>
          <Upload className="text-[var(--sce-primary)]" size={20} aria-hidden />
          <span className="min-w-0">
            <strong className="font-semibold">{dragging ? "Foto hier ablegen" : "Foto auswählen"}</strong>
            {!dragging && <span className="hidden md:inline"> oder hierher ziehen</span>}
            <span className="mt-1 block text-xs text-[var(--muted)]">JPG, PNG oder WebP · max. 4 MB</span>
          </span>
        </button>
      </div>
      {photo ? (
        <div className="space-y-4">
          <h3 className="text-sm font-semibold">Bildausschnitt</h3>
          <div className="grid items-center gap-5 sm:grid-cols-[auto_1fr]">
            <canvas ref={preview} width={640} height={640} aria-label="Vorschau des Profilfotos"
              className="mx-auto size-36 rounded-full bg-[var(--surface-2)]" />
            <div className="space-y-2">
              {(["zoom", "x", "y"] as const).map(key => (
                <label key={key} className="block text-xs font-medium">
                  {key === "zoom" ? `Zoom · ${crop.zoom}%` : key === "x" ? "Horizontal" : "Vertikal"}
                  <input type="range" className="block h-6 w-full accent-[var(--sce-color-accent-primary)]"
                    disabled={!!busy || (crop.zoom === 100 && (key === "x" ? photo.width <= photo.height : key === "y" && photo.height <= photo.width))}
                    min={key === "zoom" ? 100 : 0} max={key === "zoom" ? 300 : 100}
                    value={crop[key]} onChange={e => setCrop({ ...crop, [key]: e.target.valueAsNumber })} />
                </label>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="secondary" disabled={!!busy} onClick={close}>Abbrechen</Button>
            <Button type="button" disabled={!!busy} onClick={() => save(false)}>Foto speichern</Button>
          </div>
        </div>
      ) : url && (confirm ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-auto text-sm">Profilfoto aus dem Vereinsprofil entfernen?</p>
          <Button type="button" variant="secondary" disabled={!!busy} onClick={close}>Abbrechen</Button>
          <Button type="button" variant="danger" disabled={!!busy} onClick={() => save(true)}>Entfernen</Button>
        </div>
      ) : (
        <Button type="button" variant="ghost" size="sm" disabled={!!busy}
          onClick={() => { setNotice(""); setError(""); setConfirm(true); }}>Foto entfernen</Button>
      ))}
      <p role="status" className={busy || notice ? "text-sm" : "sr-only"}>{busy || notice}</p>
      {error && <p role="alert" className="text-sm text-[var(--sce-danger)]">{error}</p>}
    </section>
  );
}
