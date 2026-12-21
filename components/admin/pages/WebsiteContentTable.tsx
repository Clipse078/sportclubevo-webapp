import type { ReactNode } from "react";

type TableProps = { label: string; children: ReactNode; showActions: boolean };
type RowProps = {
  title: string;
  slug: string;
  status: ReactNode;
  published: string;
  updated: string;
  children?: ReactNode;
};

// Keep one set of controls in the DOM, even in a narrow split view.
export function WebsiteContentTable({ label, children, showActions }: TableProps) {
  return (
    <div className="@container min-w-0">
      <table aria-label={label} role="table" className="block w-full text-left text-sm @[52rem]:table">
        <thead role="rowgroup" className="sr-only bg-[var(--surface-2)] text-xs text-[var(--text-2)] @[52rem]:not-sr-only">
          <tr role="row" className="border-b border-[var(--border)] [&>th]:px-3 [&>th]:py-3 [&>th]:font-semibold">
            <th scope="col">Titel</th>
            <th scope="col">Status</th>
            <th scope="col">Veröffentlicht</th>
            <th scope="col">Geändert</th>
            {showActions && <th scope="col" className="text-right">Aktionen</th>}
          </tr>
        </thead>
        <tbody role="rowgroup" className="block divide-y divide-[var(--border)] @[52rem]:table-row-group">
          {children}
        </tbody>
      </table>
    </div>
  );
}

export function WebsiteContentRow({ title, slug, status, published, updated, children }: RowProps) {
  return (
    <tr role="row" className="grid min-w-0 grid-cols-2 gap-x-3 gap-y-2 bg-[var(--surface)] p-4 [overflow-wrap:anywhere] hover:bg-[var(--surface-2)] focus-within:bg-[var(--surface-2)] @[52rem]:table-row @[52rem]:[&>td]:px-3 @[52rem]:[&>td]:py-3">
      <td role="cell" className="col-span-2 min-w-0 @[52rem]:w-full">
        <p className="font-semibold leading-snug text-[var(--foreground)]">{title}</p>
        <p className="mt-1 text-xs text-[var(--text-2)]">{slug}</p>
      </td>
      <td role="cell" className="col-span-2 @[52rem]:whitespace-nowrap">{status}</td>
      <td role="cell" className="text-sm tabular-nums text-[var(--text-2)] @[52rem]:whitespace-nowrap">
        <span aria-hidden className="block text-xs @[52rem]:hidden">Veröffentlicht</span>
        {published}
      </td>
      <td role="cell" className="text-sm tabular-nums text-[var(--text-2)] @[52rem]:whitespace-nowrap">
        <span aria-hidden className="block text-xs @[52rem]:hidden">Geändert</span>
        {updated}
      </td>
      {children && (
        <td role="cell" className="col-span-2 min-w-0 border-t border-[var(--border)] pt-2 @[52rem]:border-t-0">
          <div role="group" aria-label={"Aktionen für " + title}
            className="flex flex-wrap items-center justify-start gap-1 [&>*]:min-h-11 [&>*]:min-w-11 [&>*:focus-visible]:outline-2 [&>*:focus-visible]:outline-[var(--sce-primary)] @[52rem]:flex-nowrap @[52rem]:justify-end">
            {children}
          </div>
        </td>
      )}
    </tr>
  );
}
