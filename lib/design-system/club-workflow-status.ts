import type { SceStatusTone } from "./status-tone";

/** State codes are independent of translated copy and never inferred from partial text. */
const deliveryTones: Readonly<Record<string, SceStatusTone>> = {
  PREPARED: "open",
  SENDING: "progress",
  UNCERTAIN: "waiting",
  SENT: "success",
  HELD: "waiting",
  ANSWERED: "success",
  EXPIRED: "danger",
  CANCELLED: "neutral",
};

export function consentDeliveryTone(state: string): SceStatusTone {
  return Object.hasOwn(deliveryTones, state) ? deliveryTones[state] : "neutral";
}
