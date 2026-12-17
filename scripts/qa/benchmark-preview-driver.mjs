// Local only. Each sample starts a separate process. No credentials or queries.
import { execFileSync } from 'node:child_process';
const variants = ['standard', 'bundled'];
const results = [[], []];
for (let i = 0; i < 10; i++) {
  for (const index of i % 2 ? [1, 0] : [0, 1]) {
    const code = `
      const start = performance.now();
      const before = process.cpuUsage();
      const {Pool, PrismaPg} = ${index ? 'require("sce-preview-driver")' : '{ Pool: require("pg").Pool, PrismaPg: require("@prisma/adapter-pg").PrismaPg }'};
      const pool = new Pool({max:1});
      const driver = new PrismaPg(pool);
      const cpu = process.cpuUsage(before);
      const elapsed = performance.now() - start;
      if (driver.externalPool !== pool || pool.totalCount !== 0) throw Error('Pool identity or connection count');
      console.log(JSON.stringify([Math.round(elapsed), Math.round((cpu.user + cpu.system) / 1000)]));
      pool.end();
    `;
    results[index].push(JSON.parse(execFileSync(process.execPath, ['-e', code], { encoding: 'utf8' })));
  }
}
for (const [i, samples] of results.entries()) {
  const median = column => {
    const sorted = samples.map(sample => sample[column]).sort((a, b) => a - b);
    return (sorted[4] + sorted[5]) / 2;
  };
  console.log(variants[i], { samples: samples.length, wallMs: median(0), cpuMs: median(1) });
}
