// Browser source is intentionally kept as a string: tsx/esbuild must not inject
// Node-context helper variables into Playwright's page-context callback.
// Non-scoring, synthetic fixture diagnostics only. No input values or IDs.
export const SEARCH_PHASE_PROBE = String.raw`(() => {
                const modal=document.querySelector('dialog[open][aria-label="Verein durchsuchen"]');
                if (!(modal instanceof HTMLDialogElement)) throw new Error("SEARCH_PHASE_NATIVE_DIALOG_NOT_FOUND");
                const trace=[];
                const mark=(kind,ms)=>{if(trace.length<100)trace.push({kind,ms:Math.round(ms*100)/100});};
                const open=modal.showModal.bind(modal),close=modal.close.bind(modal);
                modal.showModal=()=>{const t=performance.now();try{open();}finally{mark("native-open",performance.now()-t);}};
                modal.close=(value)=>{const t=performance.now();try{if(value===undefined)close();else close(value);}finally{mark("native-close",performance.now()-t);}};
                const frames=new MutationObserver(()=>{
                  const t=performance.now(),kind=modal.open?"open-frame":"close-frame";
                  requestAnimationFrame(()=>mark(kind,performance.now()-t));
                });
                frames.observe(modal,{attributes:true,attributeFilter:["open"]});
                const input=(event)=>{
                  if(event.target===modal||event.target instanceof Node&&modal.contains(event.target)||
                    event.target instanceof Element&&event.target.closest('button[aria-label="Verein durchsuchen"]')){
                    mark(event.type+"-dispatch",Math.max(0,performance.now()-event.timeStamp));
                  }
                };
                for(const name of ["pointerdown","click","keydown","focusin"])document.addEventListener(name,input,true);
                window.sceSearchPhaseCleanup=()=>{
                  frames.disconnect();
                  for(const name of ["pointerdown","click","keydown","focusin"])document.removeEventListener(name,input,true);
                  Reflect.deleteProperty(modal,"showModal");Reflect.deleteProperty(modal,"close");return trace;
                };
              })()`;
