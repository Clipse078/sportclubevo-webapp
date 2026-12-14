// Chromium lab probe. The caller supplies a fresh authenticated page and
// zero or two isolated, same-origin Playwright APIRequestContexts.
// No credentials, fixtures or persistent browser storage are created here.
import assert from "node:assert/strict";

const route = "/vereinsleitung/meetings";
const marker = 'data-testid="vereinsleitung-meeting-card-link"';

export async function measureMeetings({ page, origin, peers = [], expectedRows }) {
  assert.match(origin, /^https:\/\/sportclubevo-webapp-stage-[a-z0-9]+-mds-projects-462da62c\.vercel\.app$/);
  assert.ok(Number.isInteger(expectedRows) && expectedRows > 0);
  assert.ok(peers.length === 0 || peers.length === 2);
  const target = origin + route;
  const cdp = await page.context().newCDPSession(page);
  const docs = [];
  await cdp.send("Network.enable");
  cdp.on("Network.responseReceived", ({ type, response }) => {
    if (type === "Document") docs.push(response);
  });
  const asset = origin + "/file.svg";
  const [warm, ...preflights] = await Promise.all([
    page.goto(asset), ...peers.map(p => p.get(asset, { maxRedirects: 0 })),
  ]);
  assert.equal(warm.status(), 200);
  assert.match(warm.headers()["content-type"], /svg/);
  for (const res of preflights) {
    assert.equal(res.status(), 200);
    await res.dispose();
  }
  await page.addInitScript(() => {
    const m = window.meetingLab = { first: 0, paint: 0, cls: 0, long: 0 };
    const watch = (type, fn) => new PerformanceObserver(list =>
      list.getEntries().forEach(fn)).observe({ type, buffered: true });
    watch("largest-contentful-paint", e => { m.paint = e.startTime; });
    watch("layout-shift", e => { if (!e.hadRecentInput) m.cls += e.value; });
    watch("longtask", e => { m.long += e.duration; });
    function track() {
      if (document.querySelector('[data-testid="vereinsleitung-meeting-card-link"]')?.getClientRects().length) {
        m.first = performance.now();
      } else if (performance.now() < 30000) requestAnimationFrame(track);
    }
    requestAnimationFrame(track);
  });

  let work;
  let dispatched;
  const ids = [];
  await page.route(target, async interception => {
    dispatched = performance.now();
    work = Promise.allSettled(peers.map(async peer => {
      const res = await peer.get(target, { maxRedirects: 0, timeout: 45000 });
      const elapsed = Math.round(performance.now() - dispatched);
      try {
        assert.equal(res.status(), 200);
        ids.push(res.headers()["x-vercel-id"]?.split("::").pop());
        assert.equal((await res.text()).split(marker).length - 1, expectedRows);
        return elapsed;
      } finally {
        await res.dispose();
      }
    }));
    await interception.fallback();
  }, { times: 1 });

  const res = await page.goto(target, { timeout: 60000 });
  assert.equal(res.status(), 200);
  assert.equal(page.url(), target);
  assert.ok(work);
  const id = res.headers()["x-vercel-id"]?.split("::").pop();
  await page.waitForTimeout(700);
  const metrics = await page.evaluate(() => {
    const m = window.meetingLab;
    const n = performance.getEntriesByType("navigation")[0];
    return {
      start: Math.round(n.requestStart),
      wait: Math.round(n.finalResponseHeadersStart - n.requestStart),
      end: Math.round(n.responseEnd),
      row: Math.round(m.first),
      lcp: Math.round(m.paint),
      long: Math.round(m.long),
      shift: Math.round(1000 * m.cls),
      count: document.querySelectorAll('[data-testid="vereinsleitung-meeting-card-link"]').length,
      overflow: Math.max(0, document.documentElement.scrollWidth - innerWidth),
    };
  });
  const times = (await work).map(result => {
    if (result.status === "rejected") throw result.reason;
    return result.value;
  });
  assert.equal(metrics.count, expectedRows);
  assert.ok(metrics.lcp && metrics.row && metrics.wait > 0);
  const reused = docs.at(-1).connectionReused && docs[0].connectionId === docs.at(-1).connectionId;
  return { metrics, times, reused, id, ids };
}
