import Papa from "papaparse";
import { normalizePersonGender } from "./person-gender";
import {evaluatePlayerBirthYearEligibility} from "@/lib/teams/player-birth-year-eligibility";

export const fields=["Vorname","Nachname","Mitgliedsnummer","Eintritt","Geburtsdatum","E-Mail","Telefon","Strasse","Hausnummer","PLZ","Ort","Land","Teams","Mitgliedschaft","Vorname Elternteil","Nachname Elternteil","E-Mail Elternteil","Telefon Elternteil","Geschlecht"];
const aliases=["firstname|givenname","lastname|surname|familienname","mitgliednr|mitgliedsnr|memberid|membernumber","eintrittsdatum|startdate","geburtstag|birthdate|dateofbirth|dob","mail|emailadresse","mobile|phone|telefonnummer","street|straße","nr|housenumber","zip|postalcode","city|wohnort","country","team|mannschaft|mannschaften|kader","mitgliedsart|membershiptype","guardianfirstname","guardianlastname","guardianemail","guardianphone","gender|sex"];
const norm=(s:string)=>s.normalize("NFC").trim().toLowerCase().replace(/\s+/g," ");
const header=(s:string)=>norm(s).replace(/[-_ .]/g,"");
export const template="\uFEFF"+fields.join(";")+"\r\n";
/** Keep ambiguous columns distinct from deliberately skipped optional fields (-1). */
export const unresolvedColumn=-2;
export function readCsv(text:string){
  const parsed=Papa.parse<string[]>(text.replace(/^\uFEFF/,""),{skipEmptyLines:"greedy",delimitersToGuess:[";",",","\t"],preview:2002});
  const [headers,...rows]=parsed.data;
  if(parsed.errors.length||!headers||!rows.length||headers.length>80||rows.length>2000||rows.some(row=>row.length!==headers.length))throw Error("CSV mit Kopfzeile, gleich vielen Spalten und 1 bis 2’000 Datenzeilen wählen.");
  const normalized=headers.map(header);
  const mapping=fields.map((name,i)=>{
    const accepted=new Set([header(name),...aliases[i].split("|")]);
    const matches=normalized.flatMap((label,index)=>accepted.has(label)?[index]:[]);
    return matches.length>1?unresolvedColumn:matches[0]??-1;
  });
  return {headers,rows,mapping};
}
export type Team={id:string;name:string;displayName:string;ageGroup:string|null;startDate:Date};
export type Existing={firstName:string;lastName:string;email:string|null};
const kinds={aktiv:"ACTIVE_MEMBER",passiv:"PASSIVE_MEMBER",ehrenmitglied:"HONORARY_MEMBER",andere:"OTHER"} as const;
function date(s:string){
  const iso=s.replace(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/,(_,d,m,y)=>y+"-"+m.padStart(2,"0")+"-"+d.padStart(2,"0"));
  if(!/^\d{4}-\d\d-\d\d$/.test(iso))return "";
  const parsed=new Date(iso+"T00:00:00Z");
  return Number.isFinite(+parsed)&&parsed.toISOString().slice(0,10)===iso?iso:"";
}
export function planMembers(rows:string[][],teams:Team[],existing:Existing[],numbers:string[],today:string){
 const name=(p:Existing)=>norm(p.firstName)+"\0"+norm(p.lastName);
 const names=new Set(existing.map(name)),emails=new Set(existing.map(p=>norm(p.email??"")).filter(Boolean)),ids=new Set(numbers.map(norm));
 const lookup=new Map<string,Team[]>();
 for(const t of teams)for(const k of new Set([norm(t.name),norm(t.displayName),norm(t.id)])){
   if(k)lookup.set(k,[...(lookup.get(k)??[]),t]);
 }
 const issues:{row:number;reason:string}[]=[];
 const grouped=new Map<string,{values:string[];teams:Set<string>;row:number}>();
 for(const [i,values] of rows.entries()){
   const row=i+2;
   const key=values[2]?"id:"+norm(values[2]):"row:"+row;
   const group=grouped.get(key)??{values,teams:new Set<string>(),row};
   if(values.some((v,j)=>j!==12&&v!==group.values[j]))issues.push({row,reason:"Widersprüchliche Daten zur gleichen Mitgliedsnummer."});
   for(const token of values[12].split("|").map(norm).filter(Boolean))group.teams.add(token);
   grouped.set(key,group);
 }
 const people=[];
 for(const {values,teams:tokens,row} of grouped.values()){
   const [firstName,lastName,memberNumber,joined,dob,email,phone,street,houseNumber,postalCode,city,country,,kind,guardianFirstName,guardianLastName,guardianEmail,guardianPhone,gender]=values;
   const startsAt=date(joined),birth=date(dob);
   const membershipType=kinds[norm(kind||"aktiv") as keyof typeof kinds];
   const fail=(reason:string)=>issues.push({row,reason});
   if(gender && normalizePersonGender(gender)===null)fail("Geschlecht darf maximal 80 Zeichen enthalten.");
   if(!firstName||!lastName)fail("Vor- und Nachname fehlen oder sind unvollständig.");
   if(!Object.hasOwn(kinds,norm(kind||"aktiv")))fail("Mitgliedschaft prüfen.");
   if(!startsAt||startsAt>today||startsAt<"1800")fail("Eintritt fehlt, ist ungültig oder liegt in der Zukunft.");
   if(dob&&(!birth||birth>startsAt||birth<"1800"))fail("Geburtsdatum prüfen.");
   if([email,guardianEmail].some(e=>e&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)))fail("E-Mail ungültig.");
   const key=name({firstName,lastName,email});
   if(names.has(key)||email&&emails.has(norm(email))||memberNumber&&ids.has(norm(memberNumber)))fail("Mögliches Duplikat bei Name, E-Mail oder Mitgliedsnummer.");
   names.add(key);if(email)emails.add(norm(email));
   const squad=new Set<string>();
   if(tokens.size>12)fail("Maximal zwölf Teams pro Person.");
   for(const token of tokens){
     const matches=lookup.get(token);
     if(matches?.length!==1){fail("Team fehlt oder ist nicht eindeutig: "+token);continue}
     const team=matches[0];
     if(!evaluatePlayerBirthYearEligibility({categoryCode:team.ageGroup,seasonStartDate:team.startDate,birthDate:birth?new Date(birth):null}).ok)fail("Jahrgang oder Altersklasse prüfen: "+team.displayName);
     squad.add(team.id);
   }
   people.push({person:{firstName,lastName,email:email||null,phone:phone||null,street:street||null,houseNumber:houseNumber||null,postalCode:postalCode||null,city:city||null,country:country||null,guardianFirstName:guardianFirstName||null,guardianLastName:guardianLastName||null,guardianEmail:guardianEmail||null,guardianPhone:guardianPhone||null,dateOfBirth:birth?new Date(birth):null,gender:normalizePersonGender(gender),isPlayer:squad.size>0},membership:{memberNumber:memberNumber||null,membershipType,startsAt:startsAt?new Date(startsAt):null},squad:[...squad]});
 }
 return {people,issues};
}
