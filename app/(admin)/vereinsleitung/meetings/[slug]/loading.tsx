/** No meeting information is shown until the server has checked access. */
export default function MeetingLoading() {
  return (
    <div role="status" className="mx-auto max-w-[1200px] space-y-4 px-4 py-7">
      <p className="text-sm font-medium text-[var(--text-2)]">Sitzung wird geladen …</p>
      <div aria-hidden className="space-y-4 motion-safe:animate-pulse">
        <div className="flex gap-4 rounded-2xl bg-white p-5">
          <div className="h-20 w-16 shrink-0 rounded-xl bg-[var(--surface-2)]" />
          <div className="flex-1 space-y-4 py-2">
            <div className="h-6 w-2/3 rounded-lg bg-[var(--surface-2)]" />
            <div className="h-4 w-1/2 rounded-lg bg-[var(--surface-2)]" />
          </div>
        </div>
        <div className="h-12 rounded-2xl bg-white" />
        <div className="h-60 rounded-2xl bg-white" />
      </div>
    </div>
  );
}
