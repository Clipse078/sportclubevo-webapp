// Consume Vercel CLI JSON lines on stdin. Never echo raw log data.
import { createInterface } from "node:readline";

const rows = [];
let rejected = 0;
let failures = 0;
let poolWarnings = 0;
let malformed = 0;
const percentile = (values, fraction) =>
  values.length ? values.sort((a, b) => a - b)[Math.ceil(fraction * values.length) - 1] : null;

for await (const line of createInterface({ input: process.stdin })) {
  if (!line.trim()) continue;
  try {
    const event = JSON.parse(line);
    const message = event.data?.message ?? event.message;
    if (typeof message !== "string") continue;
    if (message.startsWith("[SCE-POOL]")) poolWarnings++;
    if (!message.startsWith("[SCE-CAPACITY] ")) continue;
    if (message.includes("rejected: true")) { rejected++; continue; }
    const row = JSON.parse(message.slice("[SCE-CAPACITY] ".length));
    if (row.rejected === true) { rejected++; continue; }
    if (![row.ms, row.maxWaitMs, row.status, row.peakQueue, row.checkouts].every(Number.isFinite)) {
      malformed++;
      continue;
    }
    if (row.status >= 500) failures++;
    rows.push(row);
  } catch {
    malformed++;
  }
}

const successful = rows.filter(row => row.status === 200);
const p95 = percentile(successful.map(row => row.ms), 0.95);
const reasons = [];
if (successful.length < 30) reasons.push("insufficient successful samples");
if (malformed) reasons.push("malformed input");
if (failures || rejected) reasons.push("failed or rejected requests");
if (poolWarnings) reasons.push("pool pressure");
if (p95 !== null && p95 > 750) reasons.push("latency above budget");
console.log(JSON.stringify({
  observed: rows.length + rejected, successful: successful.length, rejected,
  failures, poolWarnings, malformed, handlerP95Ms: p95,
  checkoutMaxMs: Math.max(0, ...rows.map(row => row.maxWaitMs)),
  peakPoolQueue: Math.max(0, ...rows.map(row => row.peakQueue)),
  reasons,
}));
if (reasons.length) process.exitCode = 2;
