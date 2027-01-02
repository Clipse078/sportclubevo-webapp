import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const [baselinePath,candidatePath,baseSha,headSha,scope="all"]=process.argv.slice(2);
assert(scope==="all"||scope==="material");
const baseline=JSON.parse(readFileSync(baselinePath,"utf8")),candidate=JSON.parse(readFileSync(candidatePath,"utf8"));
assert.equal(baseline.mode,"baseline");assert.equal(candidate.mode,"candidate");
assert.equal(baseline.scope??"all",scope);assert.equal(candidate.scope??"all",scope);
assert.equal(baseline.revision,baseSha);assert.equal(candidate.revision,headSha);
assert.deepEqual(baseline.dataset,candidate.dataset);
const p75=a=>[...a].sort((x,y)=>x-y)[Math.ceil(a.length*.75)-1];
const issues=[],report=[];
const scenarios=scope==="material"?["material"]:["funding","material"], widths=scope==="material"?[320,390,1440,3440]:[390,1440,3440];
for(const exact of [baseline,candidate]){
  assert.equal(exact.observations.length,2*scenarios.length*widths.length*6);
  assert.equal(exact.interactions.length,2*scenarios.length*widths.length);
}
for(const cacheMode of ["uncached","warm-cache"])for(const scenario of scenarios)for(const width of widths){
  const select=r=>r.observations.filter(x=>x.cacheMode===cacheMode&&x.width===width&&x.scenario===scenario).sort((a,b)=>a.visit-b.visit);
  const a=select(baseline),b=select(candidate);
  assert.deepEqual(a.map(x=>x.visit),[0,1,2,3,4,5]);assert.deepEqual(b.map(x=>x.visit),[0,1,2,3,4,5]);
  for(const row of [...a,...b])for(const metric of ["lcp","ttfb","cls","usefulMs","previewOpenMs","transfer","cachedStatic"]){
    assert(typeof row[metric]==="number"&&Number.isFinite(row[metric])&&row[metric]>=0,`Incomplete value: ${metric}, ${width}`);
  }
  for(const [variant,rows] of [["baseline",a],["candidate",b]]){
    if(cacheMode==="uncached"&&rows.some(row=>row.cachedStatic!==0))issues.push({cacheMode,scenario,width,variant,reason:"Unexpected cache hit in original uncached gate"});
    if(cacheMode==="warm-cache"&&rows.slice(1).some(row=>row.cachedStatic<1))issues.push({cacheMode,scenario,width,variant,reason:"Warm visit has no independently observed static-cache hit"});
  }
  const metrics=[
    ["cold LCP",a[0].lcp,b[0].lcp,2500],
    ["repeat LCP",p75(a.slice(1).map(x=>x.lcp)),p75(b.slice(1).map(x=>x.lcp)),1000],
    ["repeat TTFB",p75(a.slice(1).map(x=>x.ttfb)),p75(b.slice(1).map(x=>x.ttfb)),300],
    ["repeat useful route",p75(a.slice(1).map(x=>x.usefulMs)),p75(b.slice(1).map(x=>x.usefulMs)),1000],
    ["open preview",p75(a.map(x=>x.previewOpenMs)),p75(b.map(x=>x.previewOpenMs)),1000],
    ["CLS",Math.max(...a.map(x=>x.cls)),Math.max(...b.map(x=>x.cls)),.05],
    ["repeat transfer bytes",p75(a.slice(1).map(x=>x.transfer)),p75(b.slice(1).map(x=>x.transfer)),Infinity],
  ];
  for(const [metric,before,after,target] of metrics){
    report.push({cacheMode,scenario,width,metric,before,after,target:Number.isFinite(target)?target:null});
    if(after>target)issues.push({cacheMode,scenario,width,metric,reason:"budget",after,target});
    if(metric!=="CLS"&&before>0&&after>before*1.1)issues.push({cacheMode,scenario,width,metric,reason:"potential >10% regression; repeat before acceptance",before,after});
  }
  if(b.some(x=>x.overflow))issues.push({cacheMode,scenario,width,reason:"page overflow"});
  const matchingScroll=candidate.interactions.filter(x=>x.cacheMode===cacheMode&&x.width===width&&x.scenario===scenario&&x.kind==="scroll-and-input-lab");
  assert.equal(matchingScroll.length,1,`Expected exactly one independent scroll sample: ${cacheMode}/${scenario}/${width}`);
  const [scroll]=matchingScroll;
  assert(Number.isFinite(scroll.p95FrameMs)&&Number.isFinite(scroll.worstFrameMs)&&Array.isArray(scroll.scrollLongTasks));
  if(scroll.p95FrameMs>20||scroll.worstFrameMs>100||scroll.scrollLongTasks.some(x=>x>50))issues.push({cacheMode,scenario,width,reason:"scroll budget",scroll});
}
// Preserve a compact network attribution in the exact CI log when a lab gate
// fails. Full per-visit waterfalls and screenshots remain in the existing artifacts.
const diagnosticGroups=[...new Set(issues.map(x=>`${x.cacheMode}/${x.scenario}/${x.width}`))];
for(const group of diagnosticGroups){
  const [cacheMode,scenario,widthString]=group.split("/");
  const width=Number(widthString);
  const visits=candidate.observations.filter(x=>x.cacheMode===cacheMode&&x.scenario===scenario&&x.width===width).sort((a,b)=>a.visit-b.visit);
  if(!visits.length)continue;
  const worst=visits.reduce((a,b)=>b.usefulMs>a.usefulMs?b:a);
  console.log("SCE_FUNDING_FAILURE_WATERFALL",JSON.stringify({cacheMode,scenario,width,visit:worst.visit,usefulMs:worst.usefulMs,lcp:worst.lcp,ttfb:worst.ttfb,transfer:worst.transfer,resources:worst.waterfall?.slice(0,10)??[]}));
}
console.log("SCE_FUNDING_COMPARISON",JSON.stringify({baseline:baseSha,candidate:headSha,scope,report,issues,limitations:"One paired lab run, original no-cache interception and additional cache-enabled with a reject-only loopback proxy and observed static-cache hits, not field INP/real-device/cold-server/independent visual or 9.5 acceptance. Potential regressions require repeat; both gates mandatory."}));
if(issues.length)process.exitCode=1;
