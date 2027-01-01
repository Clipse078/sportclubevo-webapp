import {describe,it,expect} from "vitest";
import {artwork,designs,palettes,picks,fromPixels,readDesign,defaultDesign} from "../display-design";
import {parseScreen1StudioJson,serializeScreen1StudioConfig} from "../screen1-studio-types";

describe("Display Studio",()=>{
  it("retains distinct previews across every palette and mode",()=>{
    expect(new Set(picks).size).toBe(12);
    expect(new Set(designs).size).toBe(158);
    expect(palettes).toHaveLength(36);
    for(const [,base,accent] of palettes)for(const light of [true,false]){
      expect(new Set(designs.map((_,id)=>artwork({id,base,accent},light))).size).toBe(158);
    }
  });
  it("ignores matte and transparent pixels",()=>{
    expect(fromPixels(new Uint8ClampedArray([255,255,255,255,255,0,0,0]))).toBeUndefined();
    expect(fromPixels(new Uint8ClampedArray([255,0,0,255,0,0,255,255]))).toEqual({base:"#ff0000",accent:"#0000ff"});
  });
  it("round trips designs alongside existing card data",()=>{
    const config={design:defaultDesign,cardOverrides:{a:{preferNextPage:true}}};
    expect(parseScreen1StudioJson(serializeScreen1StudioConfig(config))).toEqual(config);
    expect(readDesign({...defaultDesign,id:158})).toBeUndefined();
    expect(readDesign({...defaultDesign,accent:"url(x)"})).toBeUndefined();
  });
});