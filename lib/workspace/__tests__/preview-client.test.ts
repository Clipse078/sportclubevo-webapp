// @vitest-environment node
import {describe,it,expect,vi} from "vitest";
import {readWorkspacePreview,WORKSPACE_INSPECTOR_PREVIEW_LIMIT} from "../preview-client";
const input=()=>({documentId:"doc/a",versionId:"v 1",mimeType:"image/png",sizeBytes:3,signal:new AbortController().signal});
const response=(status=200,mime="image/png")=>new Response(new Uint8Array([1,2,3]),{status,headers:{"content-type":mime}});
describe("bounded pinned preview",()=>{
  it("fetches the selected immutable version without cache, and verifies the body",async()=>{
    const transport=vi.fn(async()=>response());
    const blob=await readWorkspacePreview(input(),transport as unknown as typeof fetch);
    expect(blob.type).toBe("image/png");expect(blob.size).toBe(3);
    expect(transport).toHaveBeenCalledWith("/api/workspace/documents/doc%2Fa/preview?versionId=v%201",expect.objectContaining({cache:"no-store",redirect:"error",credentials:"same-origin"}));
  });
  it.each([[403,"image/png"],[200,"text/html"],[404,"application/json"]])("rejects %s %s rather than displaying provider error content",async(status,mime)=>{
    await expect(readWorkspacePreview(input(),(async()=>response(Number(status),String(mime))) as typeof fetch)).rejects.toThrow();
  });
  it("does not fetch oversized declared versions",async()=>{
    const transport=vi.fn();await expect(readWorkspacePreview({...input(),sizeBytes:WORKSPACE_INSPECTOR_PREVIEW_LIMIT+1},transport as unknown as typeof fetch)).rejects.toThrow();expect(transport).not.toHaveBeenCalled();
  });
  it("cancels streaming content exceeding the bounded limit",async()=>{
    const cancel=vi.fn();let count=0;
    const stream=new ReadableStream<Uint8Array>({pull(c){if(count++<2)c.enqueue(new Uint8Array(WORKSPACE_INSPECTOR_PREVIEW_LIMIT));else c.close()},cancel});
    const res=new Response(stream,{headers:{"content-type":"image/png"}});
    await expect(readWorkspacePreview(input(),(async()=>res) as typeof fetch)).rejects.toThrow("Preview too large");
  });
  it("refuses a truncated or changed version body",async()=>{
    await expect(readWorkspacePreview({...input(),sizeBytes:4},(async()=>response()) as typeof fetch)).rejects.toThrow("Preview changed");
  });
});
