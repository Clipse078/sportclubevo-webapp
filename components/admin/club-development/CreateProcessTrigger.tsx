import Link from "next/link";
import { Plus } from "lucide-react";

export default function CreateProcessTrigger() {
  return (
    <Link
      href="/vereinsleitung/prozesse/new"
      data-testid="process-create-link"
      className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--sce-primary)] px-4 py-2 text-sm font-medium text-white hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sce-primary)]"
    >
      <Plus aria-hidden="true" className="h-4 w-4" />
      Neuer Prozess
    </Link>
  );
}
