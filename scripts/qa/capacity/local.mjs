// Local-only virtual user test. No Vercel HTTP traffic.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
if (process.argv[2] !== '--isolated-qa' || process.env.VERCEL || process.env.NODE_ENV === 'production')
    throw Error('Requires local --isolated-qa');
const assert = require('node:assert/strict'), crypto = require('node:crypto'), http = require('node:http');
const { setTimeout: sleep } = require("node:timers/promises");
const fs = require("node:fs");
const u = new URL(process.env.DB_INPUT);
assert.equal(u.hostname, 'ep-twilight-poetry-b22v4r74-pooler.c-6.eu-central-1.aws.neon.tech');
assert.equal(u.username, 'staff_preview_app');
assert.equal(u.pathname, '/sce_staff_preview');
assert(!process.env.VERCEL);
const pin = crypto.createHash("sha256").update(u.hostname + ":sce_staff_preview").digest("hex").slice(0, 16);
Object.assign(process.env, { DATABASE_URL: u.href, SCE_MEETING_READER: "1", SCE_CAPACITY_TRIAL: "1", SCE_DATA_ENVIRONMENT: "PREVIEW", SCE_ISOLATED_PREVIEW_FINGERPRINT: pin, SCE_DATA_DATABASE_FINGERPRINT: pin, VERCEL_ENV: "preview" });
const sessions = require('./capacity-sessions.cjs');
assert.equal(require('@/auth').auth, sessions.auth);
assert.equal(require('@/lib/db/reader-factory').PrismaClient, require('sce-meeting-reader').PrismaClient);
const { GET } = require('../../../app/api/meetings/route.ts');

const { PrismaPg } = require('@prisma/adapter-pg');
const db = new (require('@prisma/client').PrismaClient)({ adapter: new PrismaPg({ connectionString: u.href, max: 2 }) });
fs.mkdirSync('.tmp', { recursive: true });
const prefix = 'bench-' + crypto.randomUUID();
const clubs = Array.from({ length: 4 }, (_, i) => prefix + '-club-' + i);
const actors = Array.from({ length: 100 }, (_, i) => ({ id: prefix + '-u-' + i, tenantId: clubs[process.argv.includes('--skew') ? Math.max(0, Math.floor(i / 10) - 6) : i % 4], key: crypto.randomUUID() }));
const byKey = new Map(actors.map(a => [a.key, a]));
const perm = prefix + '-view', role = t => t + '-read';
const meetings = actors.flatMap(a => Array.from({ length: 3 }, (_, i) => ({ id: a.id + '-m' + i, slug: a.id + '-m' + i, title: 'Fixture ' + i, tenantId: a.tenantId, createdByUserId: a.id, visibilityScope: 'PRIVATE', meetingDate: new Date(Date.now() + 86400000 * (i + 1)) })));
async function seed() {
    assert.equal(await db.permission.count({ where: { key: 'meetings.view' } }), 0);
    await db.$transaction([
        db.tenant.createMany({ data: clubs.map((id, i) => ({ id, key: id, name: 'Capacity QA ' + i })) }),
        db.user.createMany({ data: actors.map(({ id, tenantId }) => ({ id, tenantId, email: id + '@example.invalid', passwordHash: '!', firstName: 'Synthetic', lastName: 'Reader' })) }),
        db.tenantMembership.createMany({ data: actors.map(({ id, tenantId }) => ({ id: id + '-member', tenantId, userId: id })) }),
        db.role.createMany({ data: clubs.map(t => ({ id: role(t), key: role(t), name: 'Capacity reader', tenantId: t, scope: 'TENANT', canAccessVereinsleitung: true })) }),
        db.permission.create({ data: { id: perm, key: 'meetings.view', name: 'Capacity read only', grantableByAdmin: true, module: 'MEETINGS', scope: 'TENANT' } }),
        db.rolePermission.createMany({ data: clubs.map(t => ({ roleId: role(t), permissionId: perm })) }),
        db.userRole.createMany({ data: actors.map(({ id, tenantId }) => ({ id: id + '-grant', roleId: role(tenantId), tenantId, userId: id })) }),
        db.meeting.createMany({ data: meetings })
    ]);
}
async function cleanup() {
    const userId = { in: actors.map(a => a.id) }, tenantId = { in: clubs }, roleId = { in: clubs.map(role) };
    await db.$transaction([
        db.userPermissionOverride.deleteMany({ where: { tenantId, userId, permissionId: perm } }),
        db.meeting.deleteMany({ where: { id: { in: meetings.map(m => m.id) }, tenantId, createdByUserId: userId } }),
        db.userRole.deleteMany({ where: { userId, tenantId, roleId } }),
        db.rolePermission.deleteMany({ where: { roleId, permissionId: perm } }),
        db.role.deleteMany({ where: { id: roleId, tenantId } }),
        db.permission.deleteMany({ where: { id: perm } }),
        db.tenantMembership.deleteMany({ where: { userId, tenantId } }),
        db.user.deleteMany({ where: { id: userId, tenantId } }),
        db.tenant.deleteMany({ where: { id: tenantId } })
    ]);
    for (const model of ["tenant", "user", "role", "meeting", "permission", "userPermissionOverride", "tenantMembership", "userRole"])
        assert.equal(await db[model].count({ where: { id: { startsWith: prefix } } }), 0);
    console.log('verified cleanup');
}
const observe = [];
for (const fn of ['warn', 'info']) {
    const log = console[fn];
    console[fn] = (k, v) => { if (k === '[SCE-CAPACITY]') {
        observe.push(typeof v === 'string' ? JSON.parse(v) : v);
        return;
    } if (k === '[SCE-READER]')
        log(k, v); };
}
const mixed = process.argv[3] === "--mixed"
    ? (await import("./mixed.mjs")).mixedScenario({db, clubs, prefix, actors, role, observe})
    : null;
const path = mixed ? "/qa/mixed" : "/api/meetings";
let activeHandlers = 0, peakHandlers = 0;
const server = http.createServer(async (req, res) => {
    const a = byKey.get(req.headers.authorization);
    if (req.method !== 'GET' || req.url !== path || !a) {
        res.writeHead(403);
        res.end();
        return;
    }
    peakHandlers = Math.max(peakHandlers, ++activeHandlers);
    try {
        const reply = await sessions.store.run({ user: { id: a.id, effectiveUserId: a.id, activeTenantId: a.tenantId } }, mixed?.handle ?? GET);
        res.writeHead(reply.status, Object.fromEntries(reply.headers));
        res.end(await reply.text());
    }
    catch (e) {
        console.log('handler failed', e.name, e.code);
        res.writeHead(500);
        res.end();
    } finally { activeHandlers--; }
});
let inFlight = 0, peak = 0;
async function visit(a, status = 200) {
    const start = performance.now();
    peak = Math.max(peak, ++inFlight);
    try {
        const res = await fetch('http://127.0.0.1:' + server.address().port + path, { headers: { authorization: a.key }, redirect: 'error', signal: AbortSignal.timeout(8000) });
        if (status === "burst" && res.status === 503) {
            assert.equal(res.headers.get("retry-after"), "2");
            await res.text();
            return null;
        }
        if (status === "burst") status = 200;
        assert.equal(res.status, status);
        const body = await res.json();
        if (mixed && status === 200) mixed.verify(a, body);
        else if (status === 200) {
            assert.equal(body.meetings.length, 3);
            assert.deepEqual(body.meetings.map(m => m.id).sort(), [0, 1, 2].map(i => a.id + '-m' + i));
        }
        return Math.round(performance.now() - start);
    }
    finally {
        inFlight--;
    }
}
const pct = (a, p) => [...a].sort((a, b) => a - b)[Math.ceil(p * a.length) - 1];
async function main() {
    let seeded = false;
    try {
        await seed();
        seeded = true;
        await new Promise(r => server.listen(0, '127.0.0.1', r));
        if (mixed) {
            await mixed.seed();
            try {
                await mixed.run(visit, () => [peak, peakHandlers]);
            } finally {
                await mixed.cleanup();
            }
            return;
        }
        console.log('local warmup', await visit(actors[0]));
        assert.equal(globalThis.prismaPool.options.max, 8);
        assert.equal(globalThis.prismaPool.options.connectionTimeoutMillis, 1200);
        assert(observe.length);
        const report = [];
        const burst = process.argv[3] === "--burst";
        if (burst) {
            observe.length = 0;
            peak = 0;
            const replies = await Promise.allSettled(actors.map(a => visit(a, "burst")));
            const failures = replies.filter(r => r.status === "rejected");
            const ok = replies.filter(r => r.status === "fulfilled" && r.value !== null).map(r => r.value);
            const retry = replies.length - ok.length - failures.length;
            const row = {
                peak, peakHandlers,
                totalCheckouts: observe.reduce((sum, x) => sum + (x.checkouts ?? 0), 0),
                byClub: clubs.map(id => replies.filter((r, i) => actors[i].tenantId === id && r.status === 'fulfilled' && r.value !== null).length),
                served: ok.length, retry, failures: failures.length,
                p95: ok.length ? pct(ok, 0.95) : null,
                maxQueue: Math.max(...observe.map(o => o.peakQueue ?? 0)),
                waiting: globalThis.prismaPool.waitingCount,
                pool: globalThis.prismaPool.totalCount,
            };
            console.log("BURST", JSON.stringify(row));
            fs.writeFileSync('.tmp/' + prefix + '-burst.json', JSON.stringify(row));
            assert.equal(failures.length, 0);
            assert.equal(row.waiting, 0);
            assert.equal(observe.length, actors.length);
            console.log("next authorized read", await visit(actors[1]));
            if (row.peak !== 100 || row.peakHandlers !== 100 || retry || row.p95 > 750) process.exitCode = 2;
        }
        for (const n of burst ? [] : [3, 10, 25, 50, 100]) {
            peak = 0;
            observe.length = 0;
            const samples = [];
            for (let cycle = 0; cycle < Math.max(2, Math.ceil(30 / n)); cycle++) {
                let stop = false;
                const batch = await Promise.allSettled(actors.slice(0, n).map(async (a, i) => {
                    await sleep(Math.floor(i * Math.min(1000, 10000 / n)));
                    if (stop)
                        return;
                    try {
                        samples.push(await visit(a));
                    }
                    catch (e) {
                        stop = true;
                        throw e;
                    }
                }));
                const bad = batch.find(b => b.status === 'rejected');
                if (bad)
                    throw bad.reason;
            }
            const row = { users: n, count: samples.length, peak, p50: pct(samples, .5), p95: pct(samples, .95), worst: Math.max(...samples), readsPerRequest: Math.round(observe.reduce((n, x) => n + x.checkouts, 0) / observe.length), maxWait: Math.max(...observe.map(x => x.maxWaitMs)), maxQueue: Math.max(...observe.map(x => x.peakQueue)), pool: globalThis.prismaPool.totalCount, waiting: globalThis.prismaPool.waitingCount };
            console.log('STAGE', JSON.stringify(row));
            report.push(row);
            fs.writeFileSync('.tmp/' + prefix + '.json', JSON.stringify(report));
            assert.equal(observe.length, samples.length);
            if (row.p95 > 750 || row.waiting > 0) {
                console.log('stopped at latency or queue gate');
                process.exitCode = 2;
                break;
            }
        }
        // A restricted row forces full visibility resolution. Only its owner sees it.
        const first = { id: actors[0].id + '-m0', tenantId: clubs[0] };
        await db.meeting.update({ where: first, data: { visibilityScope: 'RESTRICTED' } });
        await Promise.all([visit(actors[0]), visit(actors[4])]);
        await db.meeting.update({ where: first, data: { visibilityScope: 'PRIVATE' } });
        console.log("restricted visibility verified");
        await db.userPermissionOverride.create({ data: {
            id: prefix + "-deny", tenantId: clubs[0], userId: actors[0].id, permissionId: perm, effect: "DENY"
        } });
        await Promise.all([visit(actors[0], 403), visit(actors[4])]);
        await db.userPermissionOverride.delete({ where: { id: prefix + "-deny" } });
        await visit(actors[0]);
        console.log("override denial and restoration verified");
        await db.userRole.deleteMany({ where: { id: actors[0].id + '-grant', tenantId: clubs[0] } });
        await Promise.all([visit(actors[0], 403), visit(actors[4])]);
        console.log('revocation denied, recovery', await visit(actors[1]));
    }
    finally {
        server.close();
        if (seeded)
            await cleanup();
        await db.$disconnect();
        if (globalThis.prismaPool)
            await globalThis.prismaPool.end();
    }
}
main().catch(e => { console.log('failed', e.name, e.code, e.meta?.modelName, typeof e.actual === 'number' ? e.actual : ''); process.exitCode = 1; });
