import Papa from "papaparse";

const common = ["Name","Zweitname","Vorname","Anrede"];
const contacts = ["Strasse","Adresszusatz","PLZ","Ort","Kanton","Land","E-Mail Privat","E-Mail Geschäftlich","E-Mail gesetzliche Vertretung","E-Mail gesetzliche Vertretung 2","Tel. Privat","Tel. G. Zentrale","Tel. G. direkt","Tel. Mobil","Name/Vorname des Mobilbesitzers","Tel. Mobil gesetzliche Vertretung","Name/Vorname gesetzliche Vertretung","Tel. Mobil gesetzliche Vertretung 2","Name/Vorname gesetzliche Vertretung 2","Geburtsdatum"];
export const memberHeaders = [...common,"PersonID",...contacts,"Spieler aktiv","Spielerkategorie","Teamzugehörigkeit","Liga / Stärkeklasse","Bemerkungen Verein","Funktionär aktiv","Funktion","seit","Trainer aktiv","Teamzugehörigkeit","Liga / Stärkeklasse","Schiedsrichter aktiv","Qualifikation","seit","SR-Mini aktiv","Qualifikation","seit","Betreuer aktiv","Funktion","Teamzugehörigkeit","Liga / Stärkeklasse","seit","Mitglied aktiv","Funktion","seit"];
export const playerHeaders = [...common,...contacts,"Passnummer","J+S-Nummer","AHV-Nummer","Künstlername","Nationalität","Fussballnationalität","Land SFV","Qualifikationstyp","Qualifiziert ab","Qualifiziert bis","Gesuch eingegangen am","Stammverein","Liga","Liga-Nr.","Spielklasse","TeamId","Teamzugehörigkeit","Teamzugehörigkeit seit","Position","Einsätze Team","Total Einsätze","Status","Sperrdatum","Bemerkungen","Datum der Markierung zur Abmeldung","Kommentar","Bemerkungen Verein","Datum des Fotos"];

function rows(bytes: Uint8Array, headers: string[]) {
  if (bytes.byteLength > 10 * 1024 * 1024) throw new Error("CSV exceeds size limit");
  let text: string;
  try { text = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { text = new TextDecoder("windows-1252").decode(bytes); }
  const parsed = Papa.parse<string[]>(text.replace(/^\uFEFF/, ""), {delimiter:";", header:false, skipEmptyLines:"greedy"});
  if (parsed.errors.length) throw new Error("Invalid CSV syntax");
  const [header,...data] = parsed.data;
  if (!header || header.length !== headers.length || headers.some((h,i)=>h!==header[i]?.trim())) throw new Error("Unexpected Clubcorner export layout");
  return data.map((r,i)=>{
    if (r.length !== headers.length) throw new Error("Invalid column count at record " + (i+1));
    return r.map(v=>v.trim());
  });
}

function identity(r:string[], offset:number) {
  return {lastName:r[0], middleName:r[1], firstName:r[2], birthDate:r[23+offset],
    email:r[10+offset], businessEmail:r[11+offset],
    address:{street:r[4+offset],additional:r[5+offset],postalCode:r[6+offset],city:r[7+offset],canton:r[8+offset],country:r[9+offset]},
    phones:{private:r[14+offset],businessSwitchboard:r[15+offset],businessDirect:r[16+offset],mobile:r[17+offset],mobileOwner:r[18+offset]},
    guardians:[{sourceSlot:1 as const,email:r[12+offset],phone:r[19+offset],name:r[20+offset]},
      {sourceSlot:2 as const,email:r[13+offset],phone:r[21+offset],name:r[22+offset]}].filter(g=>g.email||g.phone||g.name)};
}
function flag(value:string, record:number) {
  if(value!=="" && value!=="x") throw new Error("Invalid membership flag at record "+record);
  return value==="x";
}
export function parseClubcornerMembers(bytes:Uint8Array) {
  const seen=new Set<string>();
  return rows(bytes,memberHeaders).map((r,i)=>{
    if(!r[4] || seen.has(r[4])) throw new Error("Missing or duplicate PersonID at record "+(i+1));
    seen.add(r[4]);
    const active=(n:number)=>flag(r[n],i+1);
    return {...identity(r,1), personId:r[4],
      player:{active:active(25),category:r[26],team:r[27],league:r[28]},
      functionary:{active:active(30),function:r[31],since:r[32]},
      trainer:{active:active(33),team:r[34],league:r[35]},
      referee:{active:active(36),qualification:r[37],since:r[38]},
      miniReferee:{active:active(39),qualification:r[40],since:r[41]},
      staff:{active:active(42),function:r[43],team:r[44],league:r[45],since:r[46]},
      membership:{active:active(47),type:r[48],since:r[49]}};
  });
}
export function parseClubcornerPlayers(bytes:Uint8Array) {
  return rows(bytes,playerHeaders).map((r,i)=>{
    if(!r[24]) throw new Error("Missing pass number at record "+(i+1));
    return {...identity(r,0),passNumber:r[24],teamId:r[39],team:r[40],league:r[36],competition:r[38],teamSince:r[41],status:r[45]};
  });
}
