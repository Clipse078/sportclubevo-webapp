import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { SEARCH_PHASE_PROBE, searchMetricDelta } from "./navigation-search-phase-probe.mjs";

test("search phase probe works without any transpiler helper and restores native methods", async () => {
  const { window } = new JSDOM('<button aria-label="Verein durchsuchen">Search</button><dialog open aria-label="Verein durchsuchen"><input role="combobox"></dialog>', {runScripts:"outside-only",pretendToBeVisual:true});
  try {
    const { document, HTMLDialogElement }=window;
    const modal=document.querySelector("dialog"), trigger=document.querySelector("button");
    // jsdom does not implement the top-layer native methods. The browser QA
    // still runs the probe on real native methods after scoring.
    const open=function(){this.open=true;this.querySelector("input").focus();};
    const close=function(){this.open=false;trigger.focus();};
    Object.defineProperties(HTMLDialogElement.prototype,{showModal:{value:open,writable:true,configurable:true},close:{value:close,writable:true,configurable:true}});
    window.eval(SEARCH_PHASE_PROBE);
    assert.equal(typeof window.sceSearchPhaseCleanup,"function");
    assert.notEqual(modal.showModal,open);
    modal.close();
    await new Promise(resolve=>window.requestAnimationFrame(()=>window.requestAnimationFrame(resolve)));
    trigger.dispatchEvent(new window.MouseEvent("click",{bubbles:true}));
    modal.showModal();
    await new Promise(resolve=>window.requestAnimationFrame(()=>window.requestAnimationFrame(resolve)));
    const phases=window.sceSearchPhaseCleanup();
    for(const kind of ["native-open","native-close","open-frame","close-frame","click-dispatch","focusin-dispatch"])assert(phases.some(row=>row.kind===kind),kind+" captured");
    assert(phases.every(row=>Number.isFinite(row.ms)&&row.ms>=0));
    assert.equal(modal.showModal,open);assert.equal(modal.close,close);
  } finally { window.close(); }
});

test("missing native dialog fails explicitly rather than attributing a fabricated timing", () => {
  const { window }=new JSDOM("<div></div>",{runScripts:"outside-only"});
  try { assert.throws(()=>window.eval(SEARCH_PHASE_PROBE),/SEARCH_PHASE_NATIVE_DIALOG_NOT_FOUND/);assert.equal(window.sceSearchPhaseCleanup,undefined); }
  finally { window.close(); }
});

test("CDP diagnostic deltas preserve units and distinguish missing/reset counters from zero", () => {
  const before=[
    {name:"LayoutCount",value:8},{name:"LayoutDuration",value:.012},
    {name:"ScriptDuration",value:.05},{name:"TaskDuration",value:.1},
    {name:"RecalcStyleCount",value:4},{name:"RecalcStyleDuration",value:.03},
    {name:"Timestamp",value:1},
  ];
  const after=[
    {name:"LayoutCount",value:11},{name:"LayoutDuration",value:.0175},
    {name:"ScriptDuration",value:.05},{name:"TaskDuration",value:.01},
    {name:"RecalcStyleDuration",value:NaN},{name:"Timestamp",value:8},
  ];
  assert.deepEqual(searchMetricDelta(before,after),{LayoutCount:3,LayoutDurationMs:5.5,ScriptDurationMs:0});
  assert.deepEqual(searchMetricDelta([],after),{});
});
