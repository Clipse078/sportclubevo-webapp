import { describe, expect, it, vi } from "vitest";
import { createWorkspaceBatchMovePlan, executeWorkspaceBatchMove, previewWorkspaceBatchMove, WORKSPACE_BATCH_MOVE_LIMIT } from "@/lib/workspace/ui/workspace-batch-move";

const documents = [{ id: "a", folderId: "source", canEditDocument: true }, { id: "b", folderId: "source", canEditDocument: true }];
const plan = createWorkspaceBatchMovePlan(documents, "target")!;
const signal = () => new AbortController().signal;
const impact = (id: string, outcome = "ALLOWED_NO_ACCESS_CHANGE") => Response.json({ allowed: true, impact: { documentId: id, newFolderId: "target", outcome } });
const moved = (id: string) => Response.json({ success: true, document: { documentId: id, folderId: "target" } });

describe("explicit bounded workspace batch move", () => {
  it("requires two to ten unique editable files from one source, a different explicit destination", () => {
    expect(plan.documentIds).toEqual(["a","b"]);
    expect(createWorkspaceBatchMovePlan(documents,"source")).toBeNull();
    expect(createWorkspaceBatchMovePlan(documents,"")).toBeNull();
    expect(createWorkspaceBatchMovePlan([documents[0]!],"target")).toBeNull();
    expect(createWorkspaceBatchMovePlan([documents[0]!,documents[0]!],"target")).toBeNull();
    expect(createWorkspaceBatchMovePlan([documents[0]!,{...documents[1]!,canEditDocument:false}],"target")).toBeNull();
    expect(createWorkspaceBatchMovePlan([documents[0]!,{...documents[1]!,folderId:"other"}],"target")).toBeNull();
    expect(createWorkspaceBatchMovePlan(Array.from({length:WORKSPACE_BATCH_MOVE_LIMIT+1},(_,i)=>({id:String(i),folderId:"source",canEditDocument:true})),"target")).toBeNull();
  });
  it("checks the exact source/destination and every file without mutation, returns reduction count", async () => {
    const request=vi.fn().mockResolvedValueOnce(impact("a")).mockResolvedValueOnce(impact("b","ALLOWED_ACCESS_REDUCTION"));
    expect(await previewWorkspaceBatchMove(plan,request,signal())).toEqual({allowed:true,reductionCount:1});
    expect(request).toHaveBeenCalledTimes(2);
    expect(request).toHaveBeenNthCalledWith(1,"/api/workspace/documents/a/move-impact",expect.objectContaining({method:"POST",cache:"no-store",body:JSON.stringify({folderId:"target",expectedSourceFolderId:"source"})}));
    expect(request).toHaveBeenNthCalledWith(2,"/api/workspace/documents/b/move-impact",expect.any(Object));
  });
  it("denies a preview on stale source, widening, malformed data or unknown result, without calling move", async () => {
    for(const response of [Response.json({allowed:false}, {status:409}),Response.json({allowed:false,impact:{outcome:"DENIED_ACCESS_WIDENING"}}),impact("different"),Response.json({allowed:true}),Response.json({}, {status:503})]){
      const request=vi.fn().mockResolvedValueOnce(response);
      expect((await previewWorkspaceBatchMove(plan,request,signal())).allowed).toBe(false);
      expect(request).toHaveBeenCalledTimes(1);
      expect(request.mock.calls[0]?.[0]).toMatch(/move-impact$/);
    }
  });
  it("moves in an explicit bounded sequence using the existing endpoint, verifies exact acknowledgements", async () => {
    const request=vi.fn().mockResolvedValueOnce(moved("a")).mockResolvedValueOnce(moved("b"));
    const progress=vi.fn();
    expect(await executeWorkspaceBatchMove(plan,request,signal(),progress)).toEqual({moved:["a","b"],rejected:null,unconfirmed:null,notAttempted:[]});
    expect(request).toHaveBeenNthCalledWith(1,"/api/workspace/documents/a/move",expect.objectContaining({body:JSON.stringify({folderId:"target",expectedSourceFolderId:"source"})}));
    expect(request).toHaveBeenNthCalledWith(2,"/api/workspace/documents/b/move",expect.any(Object));
    expect(progress.mock.calls).toEqual([[1],[2]]);
  });
  it("stops after permission conflict, records accurate partial result and leaves unattempted files unchanged", async () => {
    const three=createWorkspaceBatchMovePlan([...documents,{id:"c",folderId:"source",canEditDocument:true}],"target")!;
    const request=vi.fn().mockResolvedValueOnce(moved("a")).mockResolvedValueOnce(Response.json({error:"denied"},{status:403}));
    expect(await executeWorkspaceBatchMove(three,request,signal())).toEqual({moved:["a"],rejected:"b",unconfirmed:null,notAttempted:["c"]});
    expect(request).toHaveBeenCalledTimes(2);
  });
  it("never retries a mutation with network failure, a bad acknowledgement or a server error", async () => {
    for(const response of [moved("other"),Response.json({}, {status:503})]){
      const request=vi.fn().mockResolvedValueOnce(response);
      expect(await executeWorkspaceBatchMove(plan,request,signal())).toEqual({moved:[],rejected:null,unconfirmed:"a",notAttempted:["b"]});
      expect(request).toHaveBeenCalledTimes(1);
    }
    const failed=vi.fn().mockRejectedValueOnce(new Error("connection lost"));
    expect((await executeWorkspaceBatchMove(plan,failed,signal())).unconfirmed).toBe("a");
    expect(failed).toHaveBeenCalledTimes(1);
  });
  it("times out a stalled write after 15 seconds and never retries it", async () => {
    vi.useFakeTimers();
    try {
      const request=vi.fn((_path:string,init:RequestInit)=>new Promise<Response>((_resolve,reject)=>{
        init.signal?.addEventListener("abort",()=>reject(new Error("timeout")),{once:true});
      }));
      const pending=executeWorkspaceBatchMove(plan,request,signal());
      await vi.advanceTimersByTimeAsync(15_000);
      expect(await pending).toEqual({moved:[],rejected:null,unconfirmed:"a",notAttempted:["b"]});
      expect(request).toHaveBeenCalledTimes(1);
    } finally { vi.useRealTimers(); }
  });
  it("stops before the next request if scope changes or the component unmounts", async () => {
    const controller=new AbortController();
    const request=vi.fn().mockImplementationOnce(async()=>{controller.abort();return moved("a")});
    expect(await executeWorkspaceBatchMove(plan,request,controller.signal)).toEqual({moved:["a"],rejected:null,unconfirmed:null,notAttempted:["b"]});
    expect(request).toHaveBeenCalledTimes(1);
    expect((await previewWorkspaceBatchMove(plan,request,controller.signal)).allowed).toBe(false);
    expect(request).toHaveBeenCalledTimes(1);
  });
});
