import { MapPin, Video } from "lucide-react";
import { SportMeetingRoomGlyph } from "@/components/design-system/icons/SportProfileGlyph";
import type { MeetingPresenceFields } from "@/lib/meetings/meeting-presence-location";

export function MeetingLocationGlyph({ presence }: { presence: MeetingPresenceFields }) {
  if (presence.onsiteLabel?.trim()) return <SportMeetingRoomGlyph size={14} />;
  const Icon = presence.onlineUrl ? Video : MapPin;
  return <Icon size={14} className="shrink-0" aria-hidden="true" />;
}
