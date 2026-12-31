import {describe,it,expect} from "vitest";
import QRCode from "qrcode";
import {decodeStockQr} from "./stock-qr-decoder";
import {stockQr,parseStockCode,normalizeBarcode} from "./stock-identification";
import {withKitTarget,teamKitRow,kitTargets} from "./team-kit";
import {book,stocktake,type Inventory} from "./inventory";
const item:Inventory={title:"Fixture",category:"",location:"",note:"",minimum:0,archived:false,detail:"",stock:{total:12,repair:1,loans:{"team:t":5}},lots:[{holder:"team:t",quantity:2,due:"2027-01-01",custody:{id:"a",teamSeasonId:"s1",personId:"p"}},{holder:"team:t",quantity:2,due:"2027-01-01",custody:{id:"b",teamSeasonId:"s2",personId:"p"}},{holder:"team:t",quantity:1,due:""}]};
describe("scoped stock codes",()=>{
  it("round trips a local article QR",()=>expect(parseStockCode(stockQr("a-1"))).toEqual({kind:"id",value:"a-1"}));
  it("decodes the real QR raster locally, rejects an empty frame",()=>{
    const code=stockQr("a-1"),matrix=QRCode.create(code,{errorCorrectionLevel:"M"}).modules,scale=8,margin=4;
    const width=(matrix.size+2*margin)*scale,data=new Uint8ClampedArray(width*width*4).fill(255);
    for(let y=0;y<matrix.size;y++)for(let x=0;x<matrix.size;x++)if(matrix.data[y*matrix.size+x]){
      for(let dy=0;dy<scale;dy++)for(let dx=0;dx<scale;dx++){
        const offset=4*((y*scale+margin*scale+dy)*width+x*scale+margin*scale+dx);
        data[offset]=data[offset+1]=data[offset+2]=0;
      }
    }
    expect(decodeStockQr({width,height:width,data,colorSpace:"srgb"})).toBe(code);
    data.fill(255);expect(decodeStockQr({width,height:width,data,colorSpace:"srgb"})).toBeUndefined();
  });
  it("normalizes exact barcode without changing leading zeroes",()=>expect(normalizeBarcode(" 001abc ")).toBe("001ABC"));
  it.each(["https://evil.test/a","SCE-STOCK:1:../x","SCE-STOCK:2:abc","a","a b","x".repeat(151)])("rejects invalid input %s",v=>expect(parseStockCode(v)).toBeNull());
  it("rejects invalid QR ids",()=>expect(()=>stockQr("a/b")).toThrow());
});
describe("kit target ledger",()=>{
  it("preserves stock and exact season allocations, omitting legacy and other season",()=>{
    const next=withKitTarget(item,"s1",{minimum:3,target:6});
    expect(next.stock).toEqual(item.stock);expect(next.lots).toEqual(item.lots);expect(item.kitTargets).toBeUndefined();
    expect(teamKitRow(next,"t","s1")).toEqual({minimum:3,target:6,configured:true,assigned:2,free:6,shortage:4});
  });
  it("edits and removes only selected season, persists through ordinary stock movements",()=>{
    const a=withKitTarget(withKitTarget(item,"s1",{minimum:1,target:2}),"s2",{minimum:3,target:4});
    const b=withKitTarget(a,"s1",null);expect(kitTargets(b)).toEqual([{teamSeasonId:"s2",minimum:3,target:4}]);
    expect(stocktake(b,7,"2027-01-01","Fixture count").kitTargets).toEqual(b.kitTargets);
    expect(book(b,"receive",1,"","","2027-01-01").kitTargets).toEqual(b.kitTargets);
  });
  it.each([{minimum:2,target:1},{minimum:-1,target:2},{minimum:0,target:0},{minimum:1.1,target:2},{minimum:0,target:1e7}])("rejects invalid target",target=>expect(()=>withKitTarget(item,"s1",target)).toThrow());
  it("rejects archived/sample and corrupted duplicate targets",()=>{
    expect(()=>withKitTarget({...item,archived:true},"s1",null)).toThrow();
    expect(()=>withKitTarget({...item,sample:true},"s1",null)).toThrow();
    expect(()=>kitTargets({...item,kitTargets:[{teamSeasonId:"s1",minimum:0,target:1},{teamSeasonId:"s1",minimum:0,target:2}]})).toThrow();
  });
});
