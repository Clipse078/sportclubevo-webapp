// Compare independent, same-script baseline/candidate samples. Never convert
// a synthetic browser lab into field INP, human UAT or a final quality score.
import assert from "node:assert/strict";
import { readFileSync,writeFileSync } from "node:fs";
const [baselinePath,candidatePath,baselineSha,candidateSha,outputPath]=process.argv.slice(2);
assert(baselinePath&&candidatePath&&/^[a-f0-9]{40}$/.test(baselineSha??"")&&/^[a-f0-9]{40}$/.test(candidateSha??"")&&outputPath);
const baseline=JSON.parse(readFileSync(baselinePath,"utf8"));
const candidate=JSON.parse(readFileSync(candidatePath,"utf8"));
assert.equal(baseline.mode,"baseline");assert.equal(candidate.mode,"candidate");
assert.equal(baseline.sha,baselineSha);assert.equal(candidate.sha,candidateSha);
assert.equal(baseline.conditions,candidate.conditions);
assert.notEqual(baselineSha,candidateSha);
const widths=[1440,390,320];
const rows=[],hardFailures=[],relativeSignals=[],lab95Gaps=[];
const quantile=(samples,p)=>[...samples].sort((a,b)=>a-b)[Math.ceil(samples.length*p)-1];
function stats(samples){
  assert(samples.length&&samples.every(n=>typeof n==="number"&&Number.isFinite(n)&&n>=0));
  return {n:samples.length,median:quantile(samples,.5),p75:quantile(samples,.75),worst:Math.max(...samples),samples};
}
function compare(name,bValues,cValues,budget,checkRelative=true){
  const b=stats(bValues),c=stats(cValues);
  assert.equal(b.n,c.n);
  const relativePct=b.p75===0?null:100*(c.p75-b.p75)/b.p75;
  const row={name,baseline:b,candidate:c,budget,relativePct};
  rows.push(row);
  if(budget!==null&&c.p75>budget)hardFailures.push(name);
  if(budget!==null&&c.p75>budget*.9)lab95Gaps.push(name);
  if(checkRelative&&relativePct!==null&&relativePct>10)relativeSignals.push(name);
}
function pickEntries(result,width,cache,visits){
  const selected=result.entries.filter(e=>e.width===width&&e.cache===cache&&visits.includes(e.visit));
  assert.deepEqual(selected.map(e=>e.visit).sort((a,b)=>a-b),visits,"Missing/duplicate document sample");
  return selected;
}
for(const width of widths){
  for(const [cache,visits,lcpBudget,ttfbBudget] of [
    ["fresh-browser",[0,1,2,3,4],2500,800],
    ["uncached",[0],2500,800],
    ["uncached",[1,2,3,4,5],1000,300],
    ["warm-cache",[0],2500,800],
    ["warm-cache",[1,2,3,4,5],1000,300],
  ]){
    const b=pickEntries(baseline,width,cache,visits),c=pickEntries(candidate,width,cache,visits);
    const prefix=width+" "+cache+" "+visits[0]+"-"+visits.at(-1);
    compare(prefix+" LCP",b.map(e=>e.lcp),c.map(e=>e.lcp),lcpBudget);
    compare(prefix+" CLS",b.map(e=>e.cls),c.map(e=>e.cls),.05);
    compare(prefix+" TTFB",b.map(e=>e.ttfb),c.map(e=>e.ttfb),ttfbBudget);
    compare(prefix+" useful content",b.map(e=>e.usefulMs),c.map(e=>e.usefulMs),lcpBudget);
    compare(prefix+" transfer",b.map(e=>e.transfer),c.map(e=>e.transfer),null);
    if(cache==="warm-cache"&&visits[0]===1){
      assert(b.every(e=>e.cachedStatic>0)&&c.every(e=>e.cachedStatic>0),"Genuine repeat browser cache evidence required");
    }
  }
  for(const action of ["local filter","local clear","global search result"]){
    const n=action==="global search result"?5:30;
    const get=result=>result.actions.filter(e=>e.width===width&&e.action===action).sort((a,b)=>a.sample-b.sample);
    const b=get(baseline),c=get(candidate);
    assert.deepEqual(b.map(e=>e.sample),Array.from({length:n},(_,i)=>i+1));assert.deepEqual(c.map(e=>e.sample),b.map(e=>e.sample));
    compare(width+" "+action,b.map(e=>e.elapsedMs),c.map(e=>e.elapsedMs),action==="global search result"?1000:100);
  }
}
// The original sample counts and budgets above are unchanged. A paginated
// revision must keep all 50 authorized fixture files accessible and meet a
// separate real page-transition budget (with a comparison when both page).
const pageRows=[];
assert.equal(baseline.pageAudits.length,3);assert.equal(candidate.pageAudits.length,3);
for(const width of widths){
  const b=baseline.pageAudits.find(a=>a.width===width);
  const c=candidate.pageAudits.find(a=>a.width===width);
  assert(b&&c);
  for(const audit of [b,c]){
    assert.equal(audit.authorizedCount,50);
    assert.equal(audit.pageSizes.reduce((sum,n)=>sum+n,0),50);
    if(audit.mode==="paged"){
      assert.deepEqual(audit.pageSizes,audit===c?[10,10,10,10,10]:[20,20,10]);
      assert.equal(audit.transitions.length,30);
    }else{
      assert.equal(audit.mode,"single");assert.deepEqual(audit.pageSizes,[50]);assert.equal(audit.transitions.length,0);
    }
  }
  assert.equal(c.mode,"paged");
  const cs=stats(c.transitions);
  const bs=b.mode==="paged"?stats(b.transitions):null;
  const name=width+" local page transition";
  const relativePct=bs&&bs.p75>0?100*(cs.p75-bs.p75)/bs.p75:null;
  pageRows.push({name,baseline:bs,candidate:cs,budget:100,relativePct});
  if(cs.p75>100)hardFailures.push(name);
  if(cs.p75>90)lab95Gaps.push(name);
  if(relativePct!==null&&relativePct>10)relativeSignals.push(name);
}
assert.equal(baseline.entries.length,51);assert.equal(candidate.entries.length,51);
assert.equal(baseline.actions.length,195);assert.equal(candidate.actions.length,195);
const result={baselineSha,candidateSha,conditions:baseline.conditions,rows,pageRows,hardFailures,relativeSignals,lab95Gaps,note:"9.5 lab margin is reported independently, not a final score. Relative signals require reviewed comparable repeats; no release with unresolved critical regression."};
writeFileSync(outputPath,JSON.stringify(result,null,2)+"\n");
console.log("SCE_WORKSPACE_PAIRED_COMPARISON",JSON.stringify({baselineSha,candidateSha,hardFailures,relativeSignals,lab95Gaps,pageRows:pageRows.map(r=>({name:r.name,baselineP75:r.baseline?.p75??null,candidateP75:r.candidate.p75,candidateN:r.candidate.n,budget:r.budget,relativePct:r.relativePct})),rows:rows.map(r=>({name:r.name,baselineP75:r.baseline.p75,candidateP75:r.candidate.p75,baselineN:r.baseline.n,candidateN:r.candidate.n,budget:r.budget,relativePct:r.relativePct}))}));
assert.deepEqual(hardFailures,[],"Hard workspace budgets failed");
assert.deepEqual(relativeSignals,[],"Unresolved >10% comparative signals");
