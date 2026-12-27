// Synthetic public-feed policy assertions on disposable PostgreSQL; no public route or live data.
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { accessDatabase } from "./access-memory.mjs";
import { getPublicEvents } from "../../lib/events/public-event-feed";
const state = vi.hoisted(() => ({ db: null }));
vi.mock("@/lib/db/prisma", () => ({ get prisma() { return state.db; } }));
vi.mock("@/lib/facilities/display-helpers", () => ({ batchGetEventAllocationDisplayForTenant: vi.fn() }));
let fixture;
beforeAll(async () => {
  fixture = await accessDatabase();
  const db = state.db = fixture.db;
  await db.tenant.createMany({ data: ["club","other"].map(id => ({id, key:id, name:id})) });
  const base = {tenantId:"club",source:"MANUAL",status:"SCHEDULED",reviewStage:"APPROVED",
    startAt:new Date("2030-02-01T10:00:00Z"),infoboardVisible:true,websiteVisible:false};
  await db.event.createMany({data:[
    {id:"training",type:"TRAINING"},
    {id:"tournament",type:"TOURNAMENT"},
    {id:"home",type:"MATCH",homeAway:" home "},
    {id:"away",type:"MATCH",homeAway:"AWAY"},
    {id:"wrong-home",type:"MATCH",homeAway:"HOMEWOOD"},
    {id:"unknown",type:"MATCH",homeAway:null},
    {id:"other-hidden",type:"OTHER",infoboardVisible:false},
    {id:"other-opted-in",type:"OTHER",websiteVisible:true},
    {id:"foreign",type:"TRAINING",tenantId:"other"},
    {id:"hidden",type:"TRAINING",infoboardVisible:false},
    {id:"draft",type:"TRAINING",reviewStage:"DRAFT"},
  ].map(row => ({...base,title:row.id,...row}))});
});
afterAll(async () => fixture?.close());
test("actual legacy query obeys the canonical type, opt-in, home, review and tenant constraints", async () => {
  const rows = await getPublicEvents({tenantId:"club",surface:"infoboard"});
  expect(rows.map(row=>row.id).sort()).toEqual(["home","tournament","training"]);
  expect(rows.every(row=>!("tenantId" in row))).toBe(true);
  const filtered = await getPublicEvents({tenantId:"club",surface:"infoboard",eventTypes:["TRAINING","OTHER"]});
  expect(filtered.map(row=>row.id)).toEqual(["training"]);
  expect(await getPublicEvents({tenantId:"club",surface:"infoboard",eventTypes:["OTHER"]})).toEqual([]);
  expect(await getPublicEvents({surface:"infoboard"})).toEqual([]);
});
test("website-authorized club events remain independent from the Infoboard", async () => {
  const rows = await getPublicEvents({tenantId:"club",surface:"all",eventTypes:["OTHER"]});
  expect(rows.map(row=>row.id)).toEqual(["other-opted-in"]);
});
