import { z } from "zod";

const key = z.string().regex(/^[a-zA-Z0-9_.-]{1,96}$/);
const profile = z.object({
  tenantId: key, bankProfile: key, accountRef: key,
  subscriberRef: key, readOnlyConfirmed: z.literal(true),
  noExtraCostConfirmed: z.literal(true),
  reports: z.array(z.enum(["camt.053","camt.054"])).min(1).max(2),
}).strict();

// Server-only configuration. References identify provisioned resources, never key material.
// A plan cannot initiate a connection or submit orders.
export function ebicsPlan(tenantId:string, raw?:string) {
  if (!raw) return null;
  try {
    const profiles = z.array(profile).parse(JSON.parse(raw));
    const matches = profiles.filter(p=>p.tenantId===tenantId);
    if(matches.length!==1) return null;
    const p=matches[0];
    if(profiles.some(q=>q!==p && (q.accountRef===p.accountRef || q.subscriberRef===p.subscriberRef))) return null;
    return { tenantId, bankProfile:p.bankProfile, accountRef:p.accountRef,
      subscriberRef:p.subscriberRef, version:"3.0", connected:false,
      downloads:[...new Set(p.reports)].map(report=>({direction:"download" as const, report})) } as const;
  } catch { return null; }
}
