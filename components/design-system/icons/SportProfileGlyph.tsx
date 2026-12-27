import { CopperGlyph } from "./CopperGlyph";
import { PitchGlyph } from "./PitchGlyph";
import { knownTenantSport } from "@/lib/tenant-runtime/sport-profile";

export function SportVenueGlyph({ sport, size = 22 }: { sport: string | null; size?: number }) {
  const category = knownTenantSport(sport);
  if (category === "FOOTBALL") return <PitchGlyph size={size} className="shrink-0 text-[var(--sce-pitch-line,#0a6a57)] [--sce-ink:var(--sce-pitch-line,#0a6a57)]" />;
  if (category === "BASKETBALL") {
    return (
      <svg data-sce-sport-icon="basketball-court" width={size} height={size} viewBox="0 0 24 24" fill="none"
        aria-hidden="true" className="sce-icon shrink-0 text-[var(--sce-primary)]" stroke="currentColor"
        strokeWidth={1.65} strokeLinecap="round" strokeLinejoin="round"
      >
        <rect x="2" y="4.5" width="20" height="15" rx="2" />
        <path d="M2 8a4 4 0 0 1 0 8m20-8a4 4 0 0 0 0 8m-10-11.5v5m0 5v5" />
        <circle cx="12" cy="12" r="2.5" />
      </svg>
    );
  }
  return <CopperGlyph name="facility" size={size} className="shrink-0" />;
}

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
