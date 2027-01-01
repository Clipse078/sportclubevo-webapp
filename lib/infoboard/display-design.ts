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
export const picks = [108,10,153,0,14,25,49,111,118,143,4,29];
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

function mix(x:string,y:string,t:number){
  return hex([1,3,5].map(i=>parseInt(x.slice(i,i+2),16)*(1-t)+parseInt(y.slice(i,i+2),16)*t));
}
function vector(paths:string){
  const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 100" preserveAspectRatio="none">'+paths+'</svg>';
  return 'url("data:image/svg+xml,'+encodeURIComponent(svg)+'") center / 100% 100% no-repeat';
}
// Paths, lighting gradients and mirrored footer from SCE-Club-Colours.
function edition(i:number,base:string,accent:string,foot:boolean,l:boolean){
const f=Math.floor((i-108)/5),v=(i-108)%5,x=foot?645:390
const hi=mix(base,'#ffffff',l?.4:.64),ink=l?mix(base,'#081527',.25):mix(base,'#010915',.66),a=l?mix(accent,base,.2):mix(accent,'#ffffff',.18)
let s='';const uid='m'+i+(foot?'f':'h')+(l?'l':'d')
const id=(n:string)=>'url(#'+uid+n+')'
function grad(n:string,cols:[string,number][],axis='x'){
const radial=axis==='r',tag=radial?'radialGradient':'linearGradient'
s+='<'+tag+' id="'+uid+n+'" '+(radial?'':axis==='y'?'x2="0" y2="1"':axis==='d'?'x2="1" y2="1"':'x2="1" y2="0"')+'>'+cols.map(([c,o],k)=>'<stop offset="'+(k/(cols.length-1))+'" stop-color="'+c+'" stop-opacity="'+o+'"/>').join('')+'</'+tag+'>'
}
s+='<defs>'
grad('sky',[[base,.04],[base,.54],[a,.26],[base,.18],[base,0]])
grad('mist',[[a,.68],[base,.25],[base,0]],'r')
grad('face',[[hi,.09],[hi,.58],[base,.73],[ink,.21]],'d')
grad('rim',[[a,0],[a,.65],[l?base:'#ffffff',.98],[a,.8],[hi,0]])
grad('glass',[[hi,.76],[hi,.05],[base,.25],[ink,.7]],'y')
grad('metal',[[ink,.25],[base,.65],[hi,.8],[a,.46],[ink,.22]],'d')
s+='</defs>'
function p(d:string,c:string,o=1,w=0){s+='<path d="'+d+'" opacity="'+o+'" '+(w?'stroke="'+c+'" stroke-width="'+w+'" fill="none"':'fill="'+c+'"')+'/>'}
function oval(cx:number,cy:number,rx:number,ry:number,c:string,o=1,w=0,rot=0){s+='<ellipse transform="rotate('+rot+' '+cx+' '+cy+')" cx="'+cx+'" cy="'+cy+'" rx="'+rx+'" ry="'+ry+'" opacity="'+o+'" '+(w?'stroke="'+c+'" stroke-width="'+w+'" fill="none"':'fill="'+c+'"')+'/>'}
const face=id('face'),rim=id('rim'),glass=id('glass'),metal=id('metal')
s+='<g transform="translate('+x+' '+(foot?100:0)+') scale('+(foot?-1:1)+' '+(foot?-1:1)+')">'
p('M-440 0H510V100H-440Z',id('sky'),.68)
oval(22,64,238,123,id('mist'),.65)
if(f===0){
const d=['M-340 109 C-100 -95 -80 174 190 23 S480 93 560 8','M-350 21 C-95 212 -75 -107 116 60 S400 -50 540 46','M-340 140 Q-80 94 0 40 T490 65','M-370 15 Q-130 -17 -35 60 T215 23 T490 98','M-390 64 C-100 40 -108 109 55 32 S340 132 500 85'][v]
for(let k=0;k<4;k++){s+='<g transform="translate('+(k-1)*29+' '+(k-1)*13+') rotate('+((k-1)*(v-2)*2)+')">';p(d+' L600 240H-420Z',k%2?face:glass,.64);p(d,rim,k===1?.95:.44,k===1?2:1);s+='</g>'}
}else if(f===1){
for(let k=0;k<[4,2,6,5,3][v];k++){
const cx=[0,k*75-34,k*31-74,k*12,-50+k*60][v],cy=[83,45,49,0,66][v]
const rx=[54+24*k,67,88,126-k*18,64][v],ry=[66+19*k,67,23,46+15*k,82][v]
oval(cx,cy,rx,ry,k%2?metal:glass,.61,0,v===2?-31:0);oval(cx,cy,rx,ry,rim,.92,1.6,v===2?-31:0)}
}else if(f===2){
const points=[[-155,86,-64,4,36,81,166,0],[-155,16,-85,81,53,24,158,99],[-170,69,-21,35,85,93,195,6],[-172,8,-65,56,32,1,151,77],[-176,83,-102,36,70,65,175,4]][v]
for(let j=0;j<3;j++){const [x1,y1,x2,y2]=points.slice(2*j);const d='M'+x1+' '+y1+'L'+x2+' '+y2;p(d+' L'+(x2+45)+' 120H'+(x1-80)+'Z',j===1?metal:face);p(d+' L'+(x1+36)+' -28Z',glass,.6);p(d,rim,.92,2)}
}else if(f===3){
for(let k=-4;k<5;k++){const t=k*[38,30,32,26,40][v],w=[23,10+2*(k+4),18,9,30][v],q=[67,118,44,88,20][v]
const d=v===1?'M'+t+' 0l49 50 -49 50h'+w+'l49 -50 -49 -50Z':'M'+t+' 102l'+q+' -105h'+w+'l-'+q+' 105Z'
p(d,k===v-2?a:k%2?glass:metal,k===v-2?.83:.55);if(v===3)p('M'+t+' 85h120',rim,.6,1)}
}else if(f===4){
for(let k=0;k<6;k++){const y=k*13-15,d=['M-230 '+y+'h103l53 44H74l53 -44H230','M-230 '+y+'l200 60h100l180 -56','M-240 '+y+'Q-16 '+(y+143)+' 240 '+y,'M-220 '+y+'h100l120 64 120 -64h110','M-250 '+y+'h95l45 27h70l50 25h130l140 -50'][v];p(d+'l250 70v120h-1050V60Z',k%2?glass:face,.74);p(d,rim,k===3?1:.4,k===3?2.5:1)}
}else if(f===5){
for(let k=0;k<36;k++){const t=k/35,h=3+Math.pow(Math.sin(Math.PI*t),1.6)*(10+34*Math.abs(Math.sin(t*[6,13,19,8,11][v]+v)));const y=v===3?94-h:50+Math.cos(t*6)*v*3;p('M'+(k*8.8-154)+' '+(y-h)+'v'+h*2,k%9===0?a:hi,.84,v===2?1.6:4)}
}else if(f===6){
for(let k=0;k<5;k++){const t=k*28-60,y=[108,74,123,125,83][v];const d='M'+(t-91)+' 122V'+y+'Q'+(t-91)+' '+(y-93)+' '+t+' '+(y-93)+'T'+(t+91)+' '+y+'V122';s+='<g transform="rotate('+[0,25,-28,8,50][v]+' 0 50)">';p(d,glass,.57);p(d,rim,.89,2);s+='</g>'}
}else if(f===7){
for(let k=0;k<4;k++)oval((k-1.5)*78,50+Math.cos(k*3+v)*53,132,42+v*8,k%2?id('mist'):face,.84,0,[18,-23,35,0,-45][v])
p('M-280 '+(v*20)+'Q0 '+(110-v*20)+' 270 44',rim,.85,1.4)
}else if(f===8){
for(let k=-14;k<=14;k++)for(let j=0;j<9;j++){const z=(1+Math.cos(k*.28+j*.49+v))*.5,r=.68+z*2.85;oval(k*11,j*12+2,r,v===1?1.2:r,k%7===0?a:hi,.23+.53*z,0,v*12)}
}else{
const y=88-v*15,d='M-340 '+y+'H-95L-57 '+(y-21)+'H60L98 '+y+'H335'
p(d+'V130H-340Z',face,.88);p(d,rim,1,2);p('M-57 '+(y-16)+'h117',a,.86,3)
for(let k=0;k<v+1;k++)p('M'+(-30+12*k)+' '+(y-45)+'l-6 10',hi,.84,3)
}
s+='</g>'

return vector(s);
}
function graphic(i:number,b:string,c:string,a:string,f:boolean){
const family=Math.floor(i/5),v=i%5,x=f?680:380;
let paths='',bg='linear-gradient('+(f?12:172)+'deg,'+b+' 4%,'+c+' 55%,'+b+' 98%)'
function line(d:string,o=.5,w=1,color=a){paths+='<path d="'+d+'" stroke="'+color+'" opacity="'+o+'" fill="none" stroke-width="'+w+'"/>'}
function shape(d:string,o=.2,color=a){paths+='<path d="'+d+'" fill="'+color+'" opacity="'+o+'"/>'}
if(family===0){
const d=[f?'M340 105 C530 -95 610 193 830 -10':'M100 110 Q390 -45 585 75 T1050 15', 'M-30 80 Q180 -35 420 62 T1080 20','M0 98 Q500 -70 1000 98','M0 10 C330 140 540 -75 1000 78','M0 95 C270 85 650 48 1000 75'][v]
shape(d+' L1100 130H-50Z',.35,b);for(let k=0;k<4;k++)line(d,k===3?.66:.068,[11,6,3,1][k]);if(v===1||v===3)line('M0 34 Q355 105 580 24 T1000 60',.38)
if(v===0&&!f)bg='linear-gradient(178deg,'+b+','+c+')'
}else if(family===1){
bg='radial-gradient(ellipse 23% 145% at '+(f?72:[36,40,35,43,39][v])+'% '+(f?'120%':'-25%')+','+a+'55,transparent),'+bg
for(let k=0;k<6;k++){const t=x+(k-3)*(28+v*10);shape('M'+t+' -5 l'+(12+v*9)+' 110h'+(v+1)*9+'Z',.025+.011*k)}
if(v===0)for(let k=0;k<12;k++)line('M'+(x-85+k*10)+' 9v4',.5,2)
}else if(family===2){
bg=b;const q=[x,500,f?780:290,x+30,x-30][v]
for(let k=0;k<[1,1,3,2,1][v];k++){const r=(v===1?95:33)+k*15;line('M'+(q-r)+' 50a'+r+' 53 0 1 0 '+(r*2)+' 0a'+r+' 53 0 1 0 -'+(r*2)+' 0',.28)}
line('M'+q+' 0v100',.35);if(v!==2)line('M0 '+(f?5:95)+'h1000',.44)
if(v===3||v===4)line('M310 10h170v80H310ZM330 30h40v40H330Z',.35)
}else if(family===3){
bg=b;const q=f?710:335
if(v===3)shape('M0 0H'+q+'l-40 50 40 50H0Z',.77,c)
else if(v===4)shape('M0 0H440L470 100H0ZM560 0H1000V100H530Z',.78,c)
else for(let k=0;k<[3,3,3][v];k++){const t=q+k*[13,31,48][v];shape('M'+t+' 0'+(v===1?'l27 50 -27 50h12l27 -50 -27 -50Z':'l-45 100h'+[6,12,22][v]+'l45 -100Z'),v===0?.65:.07+k*.042,k===0&&v===0?'#e47c40':a)}
}else if(family===4){
for(let k=0;k<8;k++){const t=k*11;line(['M160 120Q340 '+(-200+t*2)+' 520 '+t+'T940 110','M0 56Q240 '+t+' 460 48T1000 '+t,'M'+(x-t)+' 0q120 45 0 100','M'+(x+t)+' 110Q'+(x-200+t)+' -30 900 '+t,'M'+(x-200+t*3)+' 110l230 -125'][v],.12+k*.016,1)}
}else{
bg=v===4?bg:b
if(v===0)line('M0 50H16M984 50h16',1,3)
if(v===1)shape('M0 0H285L260 100H0Z',.72,c)
if(v===2)shape('M435 0H565V100H435Z',.86,c)
if(v===3)line(f?'M0 2h1000':'M0 98h1000',.85,1)
if(v===4)line(f?'M720 2H1000':'M0 98H280',1,2)
}
if(i===2||i===11||i===23){line('M230 92 Q370 -55 462 91 M538 91 Q650 -55 770 92',.48,1.35)}
if(i===25)bg=b
if(i===18&&f)line('M575 0l34 50 -34 50',.55,1.5)
if(i===16&&f)line('M660 0l30 50 -30 50',.5,1.3)

return vector(paths)+','+bg;
}
const positions:Record<number,number[]>={12:[49,53],13:[50,75],14:[48,83],33:[48,54],35:[27,49],46:[32,60],47:[62,34],48:[74,43],55:[42,50],57:[43,60],59:[68,43],68:[31,51],69:[42,57],70:[35,56],71:[42,57],72:[52,64],83:[59,67],94:[35,46],96:[43,57],107:[34,52]};
export function artwork(design:Design,light:boolean,footer=false){
 const {id:i,base,accent}=readDesign(design)??defaultDesign;
 const surface=light?mix('#ffffff',base,.06):mix('#051021',base,.24);
 const high=light?mix('#ffffff',base,.17):mix('#0c1829',base,.34);
 if(i>=108)return edition(i,base,accent,footer,light)+','+surface;
 if(i<10 || (i>=15 && i<30))return graphic(i,surface,high,accent,footer);
 const index=i===10?0:i<15?i-10:5+Math.floor((i-30)/3);
 const cut=i<30?0:i%3;
 const y=(positions[i+1]??[[50,50],[49.5,49.5],[52,79],[51,84],[61,58]][index]??[[50,57],[39,66],[60,44]][cut])[footer?1:0];
 // Recreate the reviewed duotone using isolated background layers.
 // Luminosity over grey removes source hue. Multiply sets the range,
 // screen adds the navy or pearl black point. Keep text outside the blend.
 const floor=light?'#a8bbcd':'#05152b';
 const range=light?'#ffffff':'#3e78b2';
 const fade=light?'#ffffff':'#05152b';
 const stops=footer?['df','cc 29%','57 44%','1f 62%','66 77%','df 90%']
   :['d2','c3 17%','3f 31%','1f 46%','66 57%','d2 66%','e1'];
 const mask=stops.map(stop=>fade+stop).join(',');
 const angle=[90,108,76][cut];
 return `linear-gradient(${angle}deg,${mask}),linear-gradient(${floor},${floor}),linear-gradient(${range},${range}),url("/images/infoboard/studio/${index}.jpg") center ${y}% / cover no-repeat,#808080`;
}
