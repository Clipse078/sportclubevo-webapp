import type { ReactNode } from "react";

type Props = {
  title: string;
  description: string;
  action?: ReactNode;
};

export default function BillingEmptyState({ title, description, action }: Props) {
  return (
    <div
      className="min-w-0 rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface-2)] px-4 py-8 text-center [overflow-wrap:anywhere] sm:px-6"
      role="status"
    >
      <p className="text-base font-semibold text-[var(--foreground)]">{title}</p>
      <p className="mx-auto mt-2 max-w-md text-sm text-[var(--text-2)]">{description}</p>
      {action ? <div className="mt-5 flex min-w-0 flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  );
}
