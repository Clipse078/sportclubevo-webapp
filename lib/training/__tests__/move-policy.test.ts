import {it,expect} from "vitest";
import {activities,allowsDirect,defaults,validPolicy} from "../move-policy";

it.each(activities)("requires explicit opt-out only for %s",activity=>{
  const policy={...defaults,[activity]:false};
  expect(validPolicy(policy)).toBe(true);
  expect(allowsDirect(null,activity,[])).toBe(false);
  expect(allowsDirect(defaults,activity,[])).toBe(false);
  expect(allowsDirect(policy,activity,[])).toBe(true);
  expect(allowsDirect(policy,activity,["Platz 1"])).toBe(false);
  for(const other of activities.filter(k=>k!==activity))expect(allowsDirect(policy,other,[])).toBe(false);
});
it("rejects malformed or cross-tenant settings",()=>{
  for(const data of [null,{}, {...defaults,tenantId:"other"},{...defaults,club:0},{...defaults,revision:-1}])
    expect(validPolicy(data)).toBe(false);
});
