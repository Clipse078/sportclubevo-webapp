import { describe, expect, it } from "vitest";
import { rankResources, snappedMinutes } from "../TimelineActions";

describe("Belegung", () => {
  it("snaps in both directions and respects the two hour suggestion window", () => {
    expect(snappedMinutes(50,400,4*3600000)).toBe(30);
    expect(snappedMinutes(-26,400,4*3600000)).toBe(-15);
    expect(snappedMinutes(400,400,4*3600000)).toBe(120);
    expect(snappedMinutes(9,0,3600000)).toBe(0);
  });
  const groups = { PITCH_HALL: [{resources:["P1","P2","P3","P4","P5","P6"].map(id=>({
    id, name:id, facilityId:id==="P3"?"B":"A",type:id==="P5"?"HALF_PITCH":"FULL_PITCH",
  }))}], DRESSING_ROOM:[{resources:["G1","G2","G3"].map(id=>({id,name:id,facilityId:"A"}))}] } as unknown as Parameters<typeof rankResources>[0];
  const selection={booking:{item:{type:"MATCH",pitchAllocations:[{facilityResourceId:"P1"}],
    dressingRoomAllocations:[{facilityResourceId:"G1"}],awayDressingRoomAllocations:[{facilityResourceId:"G2"}]},
    resource:{facilityId:"A",resourceType:"FULL_PITCH"}},pitch:true} as unknown as Parameters<typeof rankResources>[1];
  const status=new Map(["P1","P2","P3","P4","P5","G1","G2","G3"].map(id=>[id,{status:id==="P2"?"OCCUPIED":"FREE"}]));
  it("excludes current, occupied, unverified and incompatible fields and prefers the same venue",()=>{
    expect(rankResources(groups,selection,status).map(r=>r.id)).toEqual(["P4","P3"]);
    expect(rankResources(groups,{...selection,target:"P3"},status)[0].id).toBe("P3");
  });
  it("never offers the other team's dressing room",()=>{
    expect(rankResources(groups,{...selection,pitch:false,target:"G2"},status).map(r=>r.id)).toEqual(["G3"]);
  });
});