import type { Page } from "playwright";
export async function measure(page:Page, rows:{svg:string;small:string}[],paint:string,style:string){
    const errors:string[]=[];
    page.on("console",m=>{if(m.type()==="error") errors.push(m.text())});
    const metrics = await page.evaluate(async({rows,paint,style})=>{
      const canvas=document.createElement("canvas");
      const ctx=canvas.getContext("2d",{willReadFrequently:true})!;
      const sizes=[16,20,32];
      const result:number[][]=[];
      for(const size of sizes){
        // One contact sheet per size, using the actual component paths and CSS.
        canvas.width=30*size; canvas.height=Math.ceil(rows.length/30)*size;
        const body=rows.map(([regular,small],i)=>(size<24?small:regular).replace("<svg ", '<svg x="'+(i%30*size)+'" y="'+(Math.floor(i/30)*size)+'" ').replace(/width="\d+" height="\d+"/,'width="'+size+'" height="'+size+'"')).join("");
        const sheet='<svg xmlns="http://www.w3.org/2000/svg" width="'+canvas.width+'" height="'+canvas.height+'"><style><![CDATA['+style+']]></style>'+paint+body+'</svg>';
        const img=new Image();
        img.src=URL.createObjectURL(new Blob([sheet],{type:"image/svg+xml"}));
        await img.decode();
        ctx.drawImage(img,0,0);
        URL.revokeObjectURL(img.src);
        const data=ctx.getImageData(0,0,canvas.width,canvas.height).data;
        rows.forEach((_,i)=>{
          let ink=0, cx=0,cy=0,edge=0,core=0;
          for(let y=0;y<size;y++) for(let x=0;x<size;x++){
            const pixel=(Math.floor(i/30)*size+y)*canvas.width+i%30*size+x;
            const a=data[pixel*4+3]!/255;
            ink+=a;cx+=a*(x+.5);cy+=a*(y+.5);
            if(a>.64) core+=a;
            if(!x||!y||x===size-1||y===size-1) edge+=a;
          }
          if(!ink)throw Error("Empty icon "+i);
          const balance=Math.hypot(cx/ink/size-.5,cy/ink/size-.5);
          const coverage=ink/size/size;
          const penalty=Math.abs(coverage-(size<24?.235:.188))*5+balance*4+edge/ink*20+Math.max(0,.75-core/ink)*1.6;
          (result[i]??=[]).push(Number(penalty.toFixed(4)));
        });
      }
      return result;
    },{rows:rows.map(r=>[r.svg,r.small]),paint,style});
    if(errors.length)throw Error(errors.join("\n"));
  return metrics;
}
