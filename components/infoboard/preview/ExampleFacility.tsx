import styles from "./ExampleFacility.module.css";

const games=[
  ["2A + 2B","12:30 – 15:00","Brüel Cup","Gruppen A und B · 8 Teams"],
  ["01","15:30 – 17:15","FC Allschwil II – FC Therwil II","Testspiel · Kabinen 01 und 02"],
  ["2B","18:45 – 20:15","Junioren B1","Training · Kabine E3"],
  ["3A","18:45 – 20:15","Junioren C1","Training · Kabine E2"],
];

function Pitch({x,y,width,code,name}:{x:number;y:number;width:number;code:string;name:string}){
  return <g transform={`translate(${x} ${y})`}>
    <svg width={width} height={width*.56} viewBox="0 0 500 280">
      <rect width="500" height="280" rx="12" fill="var(--pitch)"/>
      {[0,100,200,300,400].map(left=><rect key={left} x={left+5} y="6" width="44" height="268" fill="white" opacity=".045"/>)}
      <g stroke="var(--mark)" fill="none" strokeWidth="2">
        <rect x="12" y="12" width="476" height="256"/>
        <path d="M250 12V268M12 52H87V228H12M488 52H413V228H488M12 99H40V181H12M488 99H460V181H488"/>
        <circle cx="250" cy="140" r="44"/>
      </g>
    </svg>
    <g transform={`translate(${width/2} ${width*.28})`}>
      <rect x={code.length>3?-88:-53} y="-32" rx="12" width={code.length>3?176:106} height="64" fill="var(--tag)"/>
      <text textAnchor="middle" y="14" fontSize="40" fontWeight="800" fill="var(--ink)">{code}</text>
    </g>
    <text textAnchor="middle" x={width/2} y={width*.56+38} fontSize="29" fontWeight="700">{name}</text>
  </g>
}

export function ExampleFacility(){
  return <section className={styles.plan} aria-label="Beispielplan der Sportanlage">
    <svg viewBox="0 0 1800 770" width="100%" height="100%" role="img" aria-labelledby="facility-example-title facility-example-description">
      <title id="facility-example-title">Beispielplan · Nur in der Vorschau</title>
      <desc id="facility-example-description">{games.map(row=>row.join(" · ")).join(". ")}</desc>
      <text x="900" y="37" textAnchor="middle" fontWeight="700" fontSize="23" letterSpacing="3" fill="var(--ib-text-muted)">BEISPIELPLAN · NUR IN DER VORSCHAU</text>
      <rect x="10" y="65" width="1010" height="690" rx="24" fill="var(--ib-card-bg)"/>
      <path d="M515 91V572H90M515 572V724" stroke="var(--studio-line)" strokeWidth="22" fill="none"/>
      <path d="M515 91V572H90M515 572V724" stroke="var(--ib-text-muted)" strokeWidth="3" strokeDasharray="10 12" fill="none"/>
      <Pitch x={46} y={190} width={434} code="01" name="Hauptplatz"/>
      <Pitch x={556} y={90} width={424} code="2A / 2B" name="Kunstrasen 2"/>
      <Pitch x={556} y={396} width={424} code="3A" name="Kunstrasen 3"/>
      <g fontSize="29" fontWeight="700">
        <rect x="46" y="619" width="384" height="94" rx="14" fill="var(--studio-line)"/>
        <text x="238" y="677" textAnchor="middle">Kabinen 01 · 02 · E2 · E3</text>
        <circle cx="515" cy="701" r="24" fill="var(--tag)"/>
        <path d="M515 713V689M505 699L515 689 525 699" stroke="var(--ink)" strokeWidth="5" fill="none"/>
        <text x="558" y="712">Eingang</text>
      </g>
      {games.map(([code,time,name,detail],i)=><g key={name} transform={`translate(1040 ${65+176*i})`}>
        <rect width="750" height="162" rx="20" fill="var(--ib-card-bg)"/>
        <rect x="24" y="18" width="144" height="42" rx="10" fill="var(--tag)"/>
        <text x="96" y="49" fontWeight="800" fontSize="27" textAnchor="middle" fill="var(--ink)">{code}</text>
        <text x="190" y="50" fontSize="31" fontWeight="700">{time}</text>
        <text x="25" y="103" fontSize="38" fontWeight="800" fontStyle="italic">{name}</text>
        <text x="26" y="141" fontSize="27" fill="var(--ib-text-muted)">{detail}</text>
      </g>)}
    </svg>
  </section>;
}
