// All private history views use the same club calendar as due dates, even
// when the operator travels. Keep the time-zone label across DST changes.
export function clubAuditTime(zone?:string|null,dayOnly=false){
  const options:Intl.DateTimeFormatOptions=dayOnly
    ?{year:"numeric",month:"2-digit",day:"2-digit"}
    :{year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",timeZoneName:"short"};
  try{
    return new Intl.DateTimeFormat("de-CH",{...options,timeZone:zone||"UTC"});
  }catch{
    return new Intl.DateTimeFormat("de-CH",{...options,timeZone:"UTC"});
  }
}
