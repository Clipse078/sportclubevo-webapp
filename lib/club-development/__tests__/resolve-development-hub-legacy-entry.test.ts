import { describe, it, expect, vi, beforeEach } from "vitest";
import type { ActorContext } from "@/lib/visibility/actor-context";
import { getInitiativeById } from "@/lib/initiatives/queries";
import { resolveDevelopmentHubLegacyEntry } from "../resolve-development-hub-legacy-entry";

vi.mock("@/lib/initiatives/queries",()=>({getInitiativeById:vi.fn()}));
// Synthetic actor, passed unmodified to the canonical authoritative scoped reader.
const actor: ActorContext = {tenantId:"synthetic-tenant", userId:"synthetic-user", roleKeys:[], permissionKeys:["initiatives.view"], orgUnitIds:[], targetGroupIds:[]};
const read=vi.mocked(getInitiativeById);
beforeEach(()=>read.mockReset());
describe("canonical single-tree legacy entry",()=>{
  it("does not redirect an already canonical URL", async()=>{
    expect(await resolveDevelopmentHubLegacyEntry({strategyId:"s"},actor)).toBeNull();
    expect(read).not.toHaveBeenCalled();
  });
  it("normalizes obsolete tabs, preserves only validated organisation and explicit focus",async()=>{
    expect(await resolveDevelopmentHubLegacyEntry({ansicht:"aufgaben",orgEinheit:"untrusted",strategyId:"s",targetId:"t",fokus:"g",returnTo:"https://example.invalid"},actor,"verified"))
      .toBe("/vereinsleitung/club-entwicklung?orgEinheit=verified&strategyId=s&targetId=t&fokus=g");
    expect(read).not.toHaveBeenCalled();
  });
  it("preserves a visible named initiative bookmark through the same actor's scoped reader",async()=>{
    read.mockResolvedValue({slug:"synthetic/a"} as NonNullable<Awaited<ReturnType<typeof getInitiativeById>>>);
    expect(await resolveDevelopmentHubLegacyEntry({ansicht:"vorhaben",initiativeId:"i"},actor))
      .toBe("/vereinsleitung/initiativen/synthetic%2Fa");
    expect(read).toHaveBeenCalledWith("i",actor);
  });
  it("does not reveal denied or missing legacy initiatives, and does not use unvalidated organisation",async()=>{
    read.mockResolvedValue(null);
    expect(await resolveDevelopmentHubLegacyEntry({initiativeId:"foreign",orgEinheit:"foreign-unit"},actor)).toBe("/vereinsleitung/club-entwicklung");
    expect(await resolveDevelopmentHubLegacyEntry({initiativeId:"missing"},actor)).toBe("/vereinsleitung/club-entwicklung");
    expect(read).toHaveBeenCalledWith("foreign",actor);
    expect(read).toHaveBeenCalledWith("missing",actor);
  });
  it("keeps explicit target context instead of overriding it with an obsolete initiative",async()=>{
    expect(await resolveDevelopmentHubLegacyEntry({initiativeId:"old",targetId:"goal"},actor))
      .toBe("/vereinsleitung/club-entwicklung?targetId=goal");
    expect(read).not.toHaveBeenCalled();
  });
});
