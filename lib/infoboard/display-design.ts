export const palettes = [["Midnight","#16334E","#88ADCE"],
["Slate","#334657","#ABC1D0"],
["Atlantic","#1B4454","#7CB8C3"],
["Lake","#1B465D","#83B2D3"],
["Pine","#21473F","#90BEAD"],
["Sage","#3D514B","#B3C9AF"],
["Stone","#464B50","#D1C7B7"],
["Sand","#51463D","#D7BC93"],
["Copper","#533C35","#CF9F83"],
["Burgundy","#502E3B","#D1A1AD"],
["Iris","#383856","#ACAEDC"],
["Plum","#463752","#C5ABCF"],
["Allschwil","#0b4aa2","#e30613"],
["Crimson / carbon","#282A32","#DC4249"],
["Ink / blue","#162332","#5683CB"],
["Graphite / gold","#24262C","#E6BB35"],
["Monochrome","#2B323D","#D9E1EA"],
["Onyx / brass","#272624","#C0A160"],
["Gold / ruby","#69492D","#C94542"],
["Navy / gold","#113F75","#F1C14D"],
["Red / sky","#A03341","#66B9D8"],
["Blue / white","#135BA4","#D4E8FA"],
["Blue / red","#153E7C","#DC3948"],
["Red / white","#A52332","#F4DCDD"],
["Blue / orange","#14558B","#EC804C"],
["Carbon / copper","#302927","#CD874B"],
["Red / gold","#961E32","#EDBF41"],
["Forest / white","#155543","#D6EBDB"],
["Forest / gold","#16523F","#DDBD54"],
["Green / black","#172B27","#66B990"],
["Orange / black","#29272A","#EF8738"],
["Violet / white","#513281","#E7DFF9"],
["Petrol / aqua","#124552","#51C8C5"],
["Navy / pink","#242948","#E885AA"],
["Wine / gold","#64283E","#D8B978"],
["Sky / navy","#173852","#69B8E7"]] as const;
export const designs = ["Brüel Wave",
"Blue Silk",
"Glacier",
"Copper Current",
"Horizon",
"Stadium Lights",
"Floodlight",
"Dawn",
"Northern Sky",
"Afterglow",
"Touchline",
"Centre Circle",
"Corner Flag",
"Penalty Area",
"Goal Line",
"Club Stripe",
"Chevron",
"Diagonal",
"Pennant",
"Split Field",
"Contour",
"Soundwave",
"Orbit",
"Ripple",
"Velocity",
"Fine Line",
"Porcelain",
"Monument",
"Copper Edge",
"Quiet Blue",
"Basketball · Hardwood / Panorama",
"Basketball · Hardwood / Diagonal",
"Basketball · Hardwood / Soft focus",
"Basketball · Hoop / Panorama",
"Basketball · Hoop / Diagonal",
"Basketball · Hoop / Soft focus",
"Tennis · Baseline / Panorama",
"Tennis · Baseline / Diagonal",
"Tennis · Baseline / Soft focus",
"Tennis · Racquet / Panorama",
"Tennis · Racquet / Diagonal",
"Tennis · Racquet / Soft focus",
"Swimming · Lanes / Panorama",
"Swimming · Lanes / Diagonal",
"Swimming · Lanes / Soft focus",
"Swimming · Pool / Panorama",
"Swimming · Pool / Diagonal",
"Swimming · Pool / Soft focus",
"Athletics · Bend / Panorama",
"Athletics · Bend / Diagonal",
"Athletics · Bend / Soft focus",
"Athletics · Sprint / Panorama",
"Athletics · Sprint / Diagonal",
"Athletics · Sprint / Soft focus",
"Volleyball · Sand / Panorama",
"Volleyball · Sand / Diagonal",
"Volleyball · Sand / Soft focus",
"Volleyball · Beach / Panorama",
"Volleyball · Beach / Diagonal",
"Volleyball · Beach / Soft focus",
"Ice hockey · Puck / Panorama",
"Ice hockey · Puck / Diagonal",
"Ice hockey · Puck / Soft focus",
"Ice hockey · Rink / Panorama",
"Ice hockey · Rink / Diagonal",
"Ice hockey · Rink / Soft focus",
"Cycling · Peloton / Panorama",
"Cycling · Peloton / Diagonal",
"Cycling · Peloton / Soft focus",
"Cycling · Road / Panorama",
"Cycling · Road / Diagonal",
"Cycling · Road / Soft focus",
"Skiing · Alpine / Panorama",
"Skiing · Alpine / Diagonal",
"Skiing · Alpine / Soft focus",
"Skiing · Powder / Panorama",
"Skiing · Powder / Diagonal",
"Skiing · Powder / Soft focus",
"Golf · Putting / Panorama",
"Golf · Putting / Diagonal",
"Golf · Putting / Soft focus",
"Golf · Fairway / Panorama",
"Golf · Fairway / Diagonal",
"Golf · Fairway / Soft focus",
"Baseball · Glove / Panorama",
"Baseball · Glove / Diagonal",
"Baseball · Glove / Soft focus",
"Baseball · Diamond / Panorama",
"Baseball · Diamond / Diagonal",
"Baseball · Diamond / Soft focus",
"Rugby · Kick-off / Panorama",
"Rugby · Kick-off / Diagonal",
"Rugby · Kick-off / Soft focus",
"Rugby · Scrum / Panorama",
"Rugby · Scrum / Diagonal",
"Rugby · Scrum / Soft focus",
"Rowing · Crew / Panorama",
"Rowing · Crew / Diagonal",
"Rowing · Crew / Soft focus",
"Rowing · Water / Panorama",
"Rowing · Water / Diagonal",
"Rowing · Water / Soft focus",
"Badminton · Shuttle / Panorama",
"Badminton · Shuttle / Diagonal",
"Badminton · Shuttle / Soft focus",
"Badminton · Strings / Panorama",
"Badminton · Strings / Diagonal",
"Badminton · Strings / Soft focus",
"Silk",
"Tidal",
"Ribbon",
"Swell",
"Crest",
"Halo",
"Eclipse",
"Transit",
"Nova",
"Lunar",
"Fold",
"Prism",
"Facet",
"Shard",
"Crystal",
"Sprint",
"Relay",
"Slipstream",
"Pace",
"Surge",
"Terrace",
"Stand",
"Arena",
"Tribune",
"Bowl",
"Pulse",
"Frequency",
"Resonance",
"Tempo",
"Cadence",
"Arch",
"Vault",
"Gateway",
"Span",
"Bridge",
"Mist",
"Dusk",
"Ember",
"Polar",
"Dawnlight",
"Matrix",
"Halftone",
"Stipple",
"Raster",
"Grain",
"Inlay",
"Border",
"Signature",
"Pinstripe",
"Seam"] as const;
export const picks = [10,0,5,11,15,20,25,29,108,114,143,155];
export type Design = { id:number; base:string; accent:string };
export const defaultDesign:Design={id:10,base:palettes[0][1],accent:palettes[0][2]};
export function validColor(v:unknown):v is string {
  return typeof v==="string" && /^#[0-9a-f]{6}$/i.test(v);
}
export function readDesign(value:unknown):Design|undefined {
  if(!value || typeof value!=="object") return;
  const {id,base,accent}=value as Partial<Design>;
  if(typeof id==="number" && Number.isInteger(id) && id>=0 && id<designs.length && validColor(base) && validColor(accent)) return {id,base,accent};
}
function hex(channels:number[]){
  return "#"+channels.map(n=>Math.round(n).toString(16).padStart(2,"0")).join("");
}
export function fromPixels(data:Uint8ClampedArray){
  const bins=new Map<number,number[]>();
  for(let i=0;i+3<data.length;i+=4){
    const r=data[i],g=data[i+1],b=data[i+2];
    if(data[i+3]<180 || Math.max(r,g,b)-Math.min(r,g,b)<28) continue;
    const key=(r>>5)*64+(g>>5)*8+(b>>5);
    const bin=bins.get(key)??[0,0,0,0];
    bin[0]+=r;bin[1]+=g;bin[2]+=b;bin[3]++;
    bins.set(key,bin);
  }
  const colors=Array.from(bins.values()).sort((a,b)=>b[3]-a[3])
    .filter(v=>v[3]>=Math.max(1,data.length/800))
    .map(v=>v.slice(0,3).map(n=>n/v[3]));
  const first=colors[0];
  if(!first)return;
  const second=colors.find(c=>Math.hypot(...c.map((n,i)=>n-first[i]))>95);
  return {base:hex(first),accent:hex(second??first.map(n=>160+n*.35))};
}
// Sport-specific line drawings in a shared 100 × 100 viewBox.
const emblems=[
"M50 6a44 44 0 1 0 .1 0M6 50h88M50 6v88M18 20Q64 50 18 80M82 20Q36 50 82 80",
"M50 6a44 44 0 1 0 .1 0M8 36Q47 34 36 91M63 9Q51 65 92 64",
"M5 63q10 -10 22 0t22 0t22 0t22 0M5 80q10 -10 22 0t22 0t22 0t22 0M18 56l31 -20 -19 -17 16 -6 23 25 -11 18M78 32a9 9 0 1 0 .1 0",
"M8 95Q8 15 95 15M22 95Q22 29 95 29M36 95Q36 43 95 43M50 95Q50 57 95 57",
"M50 6a44 44 0 1 0 .1 0M50 50Q27 37 29 12M50 50Q81 38 91 64M50 50Q50 76 15 76M36 36Q68 10 89 31",
"M20 8l29 67h39v12H42L8 12M68 62h20v5H68z",
"M23 50a20 20 0 1 0 .1 0M77 50a20 20 0 1 0 .1 0M23 70l15 -31h25L47 70H23M47 70l16 -31 14 31M38 39l-5 -10h-8M63 39l-6 -16h12",
"M4 84L42 18l23 40 12 -17 20 43ZM25 48l15 6 9 -12 11 10",
"M45 86V9l39 15 -39 12M42 74Q3 79 21 89T85 83L54 74",
"M50 6a44 44 0 1 0 .1 0M18 20Q55 50 18 80M82 20Q45 50 82 80M21 32l11 -6M26 47l12 -3M62 44l12 3M68 26l11 6",
"M10 90Q4 4 90 10Q96 96 10 90ZM30 70l40 -40M33 56l11 11M43 46l11 11M53 36l11 11",
"M9 9l82 82M91 9L9 91M9 9l6 24 18 -18ZM91 9l-6 24 -18 -18Z",
"M14 70l20 18 57 -52 -30 -26ZM14 70Q3 97 34 88M25 76l45 -59M31 81l50 -55"
];
function sportArt(id:number,color:string){
  if(id<30||id>=108)return "";
  const path=emblems[Math.floor((id-30)/6)];
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path stroke="${color}" opacity=".13" stroke-width="3" fill="none" d="${path}"/></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${id%6<3?27:73}% center / auto ${[92,133,190][id%3]}% no-repeat,`;
}
export function artwork({id,base,accent}:Design,light:boolean,footer=false){
  const x=24+(id*37)%59, angle=20+id*47%145;
  const ink=light?"#ffffff":"#071222";
  const shade=(c:string,p:number)=>"color-mix(in srgb,"+ink+" "+p+"%,"+c+")";
  const a=shade(accent,light?78:68), b=shade(base,light?88:72);
  const line=shade(accent,light?63:56);
  const edge=shade(base,light?80:62);
  if(id<5){
    const wave=[footer?"M340 105 C530 -95 610 193 830 -10":"M100 110 Q390 -45 585 75 T1050 15",
      "M-30 80 Q180 -35 420 62 T1080 20","M0 98 Q500 -70 1000 98",
      "M0 10 C330 140 540 -75 1000 78","M0 95 C270 85 650 48 1000 75"][id];
    const paths=[11,6,3,1].map(w=>`<path d="${wave}" stroke-width="${w}" opacity="${w===1 ? .66 : .068}"/>`).join("");
    const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 100" preserveAspectRatio="none" fill="none" stroke="${accent}">${paths}</svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}") center / 100% 100% no-repeat,linear-gradient(${footer?12:172}deg,${b} 4%,${edge} 55%,${b} 98%)`;
  }
  const motif=[
    `radial-gradient(ellipse 76% 145% at ${x}% -45%,${b} 54%,${line} 55%,${a} 56%,transparent 70%)`,
    `radial-gradient(ellipse 38% 140% at ${x}% 0%,${line},transparent 74%)`,
    `radial-gradient(circle closest-side at ${x}% 50%,transparent 75%,${line} 77% 80%,transparent 82%)`,
    `linear-gradient(${angle}deg,transparent ${x}%,${line} ${x}%,${edge} ${x+12}%,transparent ${x+6}%)`,
    `repeating-radial-gradient(ellipse at ${x}% 180%,transparent 0 25px,${line} 26px,transparent 28px)`,
    `linear-gradient(0deg,${line} 4%,transparent 4%)`
  ][id<30?Math.floor(id/5):id%6];
  return sportArt(id,light?"#122033":"#ffffff")+motif+`,linear-gradient(${angle}deg,${b},${edge} ${x}%,${a})`;
}
