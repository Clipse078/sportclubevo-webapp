import { CopperGlyph } from "./CopperGlyph";
import { PitchGlyph } from "./PitchGlyph";
import { knownTenantSport } from "@/lib/tenant-runtime/sport-profile";
import type { ReactNode } from "react";

function Court({name,size,children}:{name:string;size:number;children:ReactNode}){
  return <svg data-sce-sport-icon={name} width={size} height={size} viewBox="0 0 24 24" fill="none"
    aria-hidden="true" className="sce-icon sce-sport-venue shrink-0" stroke="currentColor"
    strokeWidth={1.65} strokeLinecap="round" strokeLinejoin="round">{children}</svg>;
}

/** Venue metaphor only when the existing resource is explicitly a playing field.
 * Generic facilities, meeting rooms, changing rooms and unknown sports stay neutral. */
export function SportVenueGlyph({ sport, size = 22 }: { sport: string | null; size?: number }) {
  switch(knownTenantSport(sport)){
    case "FOOTBALL":return <PitchGlyph size={size} className="sce-sport-venue shrink-0 text-[var(--sce-pitch-line,#0a6a57)] [--sce-ink:var(--sce-pitch-line,#0a6a57)]"/>;
    case "BASKETBALL":return <Court name="basketball-court" size={size}>
      <rect x="2" y="4.5" width="20" height="15" rx="2"/>
      <path d="M2 8a4 4 0 0 1 0 8m20-8a4 4 0 0 0 0 8m-10-11.5v5m0 5v5"/><circle cx="12" cy="12" r="2.5"/>
    </Court>;
    case "VOLLEYBALL":return <Court name="volleyball-court" size={size}>
      <rect x="2" y="5" width="20" height="14" rx="1.5"/><path d="M12 3.5v17M8 5v14M16 5v14M10.5 7h3m-3 5h3m-3 5h3"/>
    </Court>;
    case "HOCKEY":return <Court name="hockey-rink" size={size}>
      <rect x="2" y="4.5" width="20" height="15" rx="5"/><path d="M12 4.5v15M7 5v14M17 5v14"/><circle cx="12" cy="12" r="2.5"/>
      <path d="M2.5 10h2.5v4H2.5m19-4H19v4h2.5"/>
    </Court>;
    case "HANDBALL":return <Court name="handball-court" size={size}>
      <rect x="2" y="5" width="20" height="14" rx="1.5"/><path d="M12 5v14M2 7h1.5a5 5 0 0 1 0 10H2M22 7h-1.5a5 5 0 0 0 0 10H22M2 10H.9v4H2m20-4h1.1v4H22"/>
    </Court>;
    case "TENNIS":return <Court name="tennis-court" size={size}>
      <rect x="2" y="4.5" width="20" height="15" rx="1.5"/><path d="M2 7.5h20M2 16.5h20M12 3.5v17M7 7.5v9M17 7.5v9M7 12h10"/>
    </Court>;
    default:return <CopperGlyph name="facility" size={size} className="sce-sport-venue shrink-0"/>;
  }
}
export { SportMeetingRoomGlyph } from "./MeetingRoomGlyph";
