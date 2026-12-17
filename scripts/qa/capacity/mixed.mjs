// Loaded only by the loopback harness after the dedicated database pin is checked.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { auth } = require("./capacity-sessions.cjs");
const { getRequestEffectivePermissions } = require("@/lib/permissions/request-effective-permissions");
const { createEffectivePermissionResolver } = require("@/lib/permissions/services/effective-permission-resolver");
const { guardPreviewBurst } = require("@/lib/db/preview-capacity");
const { latestClubNews } = require("@/lib/dashboard/latest-club-news");
const { defaultMemberPage } = require("@/lib/dashboard/member-page-read");
const { getTenantOperationalDurationPolicy } = require("@/lib/operational/tenant-operational-duration-policy-service");
const { financeWorkspaceSetup } = require("@/lib/finance/server/workspace-setup");

const names = ["Dashboard","Mitglieder","Spielbetrieb","Finance"];
const keys = ["meetings.view","people.view","events.view","finance.view","users.manage_memberships"];
const caps = ["BUDGETING","FORECASTING","COMMITMENTS","REPORTING"];

export function mixedScenario({db, clubs, prefix, actors, role, observe}) {
  const tenantId = { in: clubs };
  const owned = { id: { startsWith: prefix }, tenantId };
  const ids = new Map(actors.map((a,i) => [a.id, (Math.floor(i/4)+i)%4]));
  const moduleOf = a => ids.get(a.id);
  const people = clubs.flatMap((club,c) => Array.from({length: 40+c}, (_,i) => ({
    id: club+"-p"+i, tenantId: club, firstName: "QA", lastName: "Reader"+i
  })));

  async function seed() {
    const existing = await db.permission.findMany({where:{key:{in:keys}},select:{id:true,key:true,scope:true}});
    const add = keys.filter(k => !existing.some(p => p.key === k)).map(key => ({
      id: prefix+"-"+key, key, name:key, module:"MEETINGS", scope:"TENANT"
    }));
    const grants = [...existing,...add].filter(p => p.key !== keys[0]);
    assert(grants.every(g => g.scope === "TENANT"));
    await db.$transaction([
      db.permission.createMany({data:add}),
      db.rolePermission.createMany({data:clubs.flatMap(t => grants.map(p => ({roleId:role(t),permissionId:p.id})))}),
      db.newsArticle.createMany({data:clubs.map(t => ({
        id:t+"-news",tenantId:t,slug:t,title:t,content:"QA",status:"PUBLISHED",publishedAt:new Date(1000)
      }))}),
      db.person.createMany({data:people}),
      db.personMembership.createMany({data:people.map(p => ({
        id:p.id+"-m", tenantId:p.tenantId, personId:p.id,startsAt:new Date(1000)
      }))}),
      db.tenantMatchOperationalPolicy.createMany({data:clubs.map((t,i) => ({
        id:t+"-match",tenantId:t,defaultMatchDurationMinutes:60+i*5
      }))}),
      db.financeTenantCapability.createMany({data:clubs.map((t,i) => ({
        id:t+"-finance",tenantId:t,capability:caps[i],enabled:true
      }))})
    ]);
  }
  async function cleanup() {
    const models = ["personMembership","person","newsArticle","tenantMatchOperationalPolicy","financeTenantCapability"];
    await db.$transaction([
      ...models.map(m => db[m].deleteMany({where:owned})),
      db.rolePermission.deleteMany({where:{roleId:{in:clubs.map(role)},permission:{key:{in:keys.slice(1)}}}}),
      db.permission.deleteMany({where:{id:{startsWith:prefix+"-"},key:{in:keys.slice(1)}}})
    ]);
    for (const m of models) assert.equal(await db[m].count({where:owned}),0);
  }
  async function handle() {
    return guardPreviewBurst(async () => {
      const {user:{id,activeTenantId:t}} = await auth();
      const m = ids.get(id);
      const effective = await getRequestEffectivePermissions(id,t);
      const grants = new Set([...effective.platform,...effective.tenant]);
      if (!grants.has(keys[m]) || (m === 1 && !grants.has(keys[4]))) return Response.json({}, {status:403});
      if (m === 0) return Response.json(await latestClubNews(t,new Date()));
      if (m === 1) return Response.json(await defaultMemberPage(t));
      if (m === 2) return Response.json(await getTenantOperationalDurationPolicy(t));
      const data = await financeWorkspaceSetup({tenantId:t,userId:id,permissionKeys:grants});
      return Response.json({...data.snapshot,enabled:[...data.enabledCapabilities]});
    });
  }
  function verify(a,body) {
    const t = a.tenantId, i = clubs.indexOf(t);
    switch(moduleOf(a)) {
      case 0: assert.deepEqual(body.map(n => n.id),[t+"-news"]); break;
      case 1:
        assert.equal(body.count,40+i);
        assert.equal(body.entries.length,30);
        assert(body.entries.every(e => e.person.id.startsWith(t+"-p"))); break;
      case 2: assert.equal(body.MATCH.durationMinutes,60+i*5); break;
      case 3: assert.deepEqual(body.enabled,[caps[i]]); assert.equal(body.enabledCapabilityCount,1); break;
      default: assert.fail();
    }
  }
  async function run(visit, peaks) {
    async function warmup() {
      const resolver = createEffectivePermissionResolver(db);
      for (const a of actors.slice(0,4)) {
        assert.deepEqual(await getRequestEffectivePermissions(a.id,a.tenantId),
          await resolver.getEffectivePermissions({userId:a.id,tenantId:a.tenantId}));
      }
      await Promise.all(names.map((_,i) => visit(actors.find(a => moduleOf(a)===i))));
    }
    const cold = process.argv.includes('--cold');
    if (!cold) await warmup();
    observe.length = 0;
    const results = await Promise.allSettled(actors.map(a => visit(a)));
    const timings = names.map((name,m) => {
      const ms = results.flatMap((r,i) => moduleOf(actors[i])===m && r.status==="fulfilled" ? [r.value] : []).sort((a,b)=>a-b);
      return [name,ms.length,ms[Math.ceil(ms.length*.95)-1],ms.at(-1)];
    });
    const failed = results.find(r => r.status==="rejected");
    const pool = globalThis.prismaPool;
    const row = {cold,maxWaitMs:Math.max(...observe.map(r=>r.maxWaitMs)),peaks:peaks(),timings,checkouts:observe.reduce((n,r)=>n+r.checkouts,0),pool:pool.totalCount,waiting:pool.waitingCount};
    console.log("MIXED [module,ok,p95,max]",JSON.stringify(row));
    if (failed) throw failed.reason;
    assert(timings.every(t => t[1] === 25));
    assert.equal(observe.length,100);
    assert.deepEqual(row.peaks,[100,100]);
    assert.equal(pool.waitingCount,0);
    if (timings.some(t => t[2] > 750)) process.exitCode = 2;
    if (process.argv.includes("--sustained")) {
      // Closed groups of 100 readers. Keep pressure bounded to 100 in flight,
      // rotate workloads and drain each group before the next.
      const begin = performance.now();
      const values = names.map(()=>[]);
      let rounds = 0;
      let worst = 0;
      const original = new Map(ids);
      while (performance.now()-begin < 60000 && rounds < 300) {
        for (const a of actors) ids.set(a.id,(original.get(a.id)+rounds)%4);
        observe.length = 0;
        const batch = await Promise.allSettled(actors.map(a => visit(a)));
        const error = batch.find(r=>r.status==="rejected");
        if (error) throw error.reason;
        assert.equal(observe.length,100);
        assert.equal(pool.waitingCount,0);
        batch.forEach((r,i)=>values[moduleOf(actors[i])].push(r.value));
        rounds++;
        const p95 = batch.map(r=>r.value).sort((a,b)=>a-b)[94];
        worst = Math.max(worst,p95);
        if (p95>1500) { process.exitCode=2; break; }
        await new Promise(resolve=>setTimeout(resolve,120));
      }
      for (const [id,m] of original) ids.set(id,m);
      const p95 = values.map(v=>v.sort((a,b)=>a-b)[Math.ceil(v.length*.95)-1]);
      console.log("SUSTAINED",JSON.stringify({rounds,seconds:(performance.now()-begin)/1000,p95,worst,waiting:pool.waitingCount}));
      if (p95.some(ms=>ms>750)) process.exitCode=2;
    }
    if (process.argv.includes("--continuous")) {
      const before = performance.now();
      const durations = names.map(()=>[]);
      const byClub = new Map(clubs.map(id => [id, []]));
      let fail = false;
      let started = 0;
      let completed = 0;
      let lowest = Infinity;
      let highest = 0;
      let queue = 0;
      const counts = new Map();
      const original = new Map(ids);
      observe.length = 0;
      const work = await Promise.allSettled(actors.map(async a => {
        let n = 0;
        try {
          do {
            const index = (original.get(a.id)+n)%4;
            ids.set(a.id,index);
            started++;
            highest = Math.max(highest, started-completed);
            const ms = await visit(a);
            completed++;
            durations[index].push(ms);
            byClub.get(a.tenantId).push(ms);
            queue = Math.max(queue,pool.waitingCount);
            n++;
            if (ms>3000) fail=true;
          } while (!fail && performance.now()-before < 60000 && started < 60000);
        } catch (err) {
          fail=true;
          throw err;
        } finally {
          lowest=Math.min(lowest,n);
          counts.set(a.id,n);
          ids.set(a.id, original.get(a.id));
        }
      }));
      const summary = durations.map((samples,i)=>{
        samples.sort((a,b)=>a-b);
        return [names[i],samples.length,samples[Math.ceil(samples.length*.95)-1],samples.at(-1)];
      });
      const tenants = clubs.map(id => {
        const times = byClub.get(id).sort((a,b) => a-b);
        return {
          users: actors.filter(a => a.tenantId === id).length,
          reads: times.length,
          p95: times[Math.ceil(times.length * .95)-1],
          max: times.at(-1)
        };
      });
      const checkouts = observe.reduce((sum,x)=>sum+x.checkouts,0);
      const elapsed = performance.now()-before;
      console.log("CONTINUOUS",JSON.stringify({elapsed,started,completed,highest,lowest,queue,checkouts,summary,tenants,waiting:pool.waitingCount}));
      const bad = work.find(r=>r.status==="rejected");
      if (bad) throw bad.reason;
      assert.equal(counts.size,100);
      assert.equal(highest,100);
      assert.equal(completed,started);
      assert.equal(observe.length,completed);
      assert.equal(pool.waitingCount,0);
      if (fail || elapsed<60000 || summary.some(row=>row[2]>750) || tenants.some(t=>t.users && (!t.reads || t.p95>750))) process.exitCode=2;
    }
    if (cold) await warmup();
    const revoked = actors.slice(0,4);
    await db.userRole.deleteMany({where:{id:{in:revoked.map(a => a.id+"-grant")},tenantId}});
    await Promise.all(revoked.flatMap((a,i) => [visit(a,403),visit(actors[i+16])]));
    await db.userPermissionOverride.create({data:{
      id:prefix+"-mixed-deny",tenantId:clubs[0],userId:actors[16].id,
      permissionId:prefix+"-view",effect:"DENY"
    }});
    await Promise.all([visit(actors[16],403),visit(actors[32])]);
    console.log("resolver parity, isolation, revocation and recovery passed");
  }
  return {seed,cleanup,handle,verify,run};
}
