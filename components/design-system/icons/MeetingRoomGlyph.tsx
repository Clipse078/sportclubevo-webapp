export function SportMeetingRoomGlyph({ size = 22 }: { size?: number }) {
  return (
    <svg data-sce-sport-icon="meeting-room" width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true"
      className="sce-icon shrink-0 text-[var(--sce-primary)]" stroke="currentColor"
      strokeWidth={1.65} strokeLinecap="round" strokeLinejoin="round"
    >
      <rect x="5.25" y="7.25" width="13.5" height="9.5" rx="2.75" />
      <path d="M9 4.5h1.5m3 0H15M9 19.5h1.5m3 0H15M2.75 10.25v3.5m18.5-3.5v3.5" />
    </svg>
  );
}
