// Offline-only synthetic operating data. IDs, records and invalid payment
// instruments are invented. The fixture accepts no client, URL, user, tenant,
// config or production data. No application write action is called.
import { accessDatabase } from "./access-memory.mjs";

export const localClub = "fictional-operations-a";
export const foreignClub = "fictional-operations-b";
export const fictionAccount = "invalid-offline-account-not-an-iban";
const date = value => new Date(value + "T00:00:00.000Z");
const address = {street:"Fiktive Teststrasse",houseNumber:"0",postalCode:"0000",city:"Fiktiv",countryCode:"CH"};
const memberId = (tenant, suffix) => tenant+"-"+suffix;
const sponsorId = tenant => tenant+"-sponsor";
const party = (tenantId,id,fields) => ({
  tenantId,id,identity:"custom:"+id,name:tenantId+" "+id,email:id+"@example.invalid", address,
  customer:true,supplier:false,updatedBy:"fixture-only",...fields,
});
const bill = (tenantId,id,partyId,status,amountMinor,currency) => ({
  tenantId,id,partyId,supplierName:tenantId+" supplier",number:id,normalized:id,
  title:"Fictional bill "+id,issuedOn:"2026-02-01",dueOn:"2026-03-01",
  amountMinor,currency,evidence:"fictional-ref-"+id,status,createdBy:id==="pending-self"?"fictional-reader":"fictional-other",
  ...(status==="APPROVED"?{approvedBy:"fixture-only",approvedAt:date("2026-02-02")}:
    status==="PAID"?{paidOn:"2026-02-05",closedBy:"fixture-only",closedAt:date("2026-02-05")}:{}),
});

async function seed(db, tenantId, scale) {
  await db.tenant.create({data:{id:tenantId,key:tenantId,name:"Fictional isolated club"}});
  const people = ["adult","child1","child2","expired","inactive","foreign-membership-only"];
  await db.person.createMany({data:people.map(suffix=>({
    id:memberId(tenantId,suffix),tenantId,firstName:"Fictional",lastName:suffix,
    email:tenantId+"."+suffix+"@example.invalid",isActive:suffix!=="inactive",...address,
    country:"CH",
    // Person uses postalCode/street/houseNumber/city but not countryCode.
  })).map(person=>{const row={...person};delete row.countryCode;return row;})});
  await db.personMembership.createMany({data:[
    ...["adult","child1","child2","expired","inactive"].map(suffix=>({
      id:memberId(tenantId,suffix)+"-membership",tenantId,personId:memberId(tenantId,suffix),
      membershipType:"ACTIVE_MEMBER",startsAt:date("2020-01-01"),
      ...(suffix==="expired"?{endsAt:date("2020-01-02")}:{})
    })),
    { id:memberId(tenantId,"adult") + "-additional",tenantId,personId:memberId(tenantId,"adult"),membershipType:"PASSIVE_MEMBER",startsAt:date("2020-01-01") },
  ]});
  await db.guardianRelationship.createMany({data:["child1","child2"].map(suffix=>({
    tenantId,childPersonId:memberId(tenantId,suffix),guardianPersonId:memberId(tenantId,"adult"),isPrimary:true,
  }))});
  await db.sponsorOrganisation.create({data:{
    id:sponsorId(tenantId),tenantId,name:tenantId+" Fictional sponsor",invoiceEmail:"sponsor@"+tenantId+".example.invalid",
    invoiceStreet:address.street,invoiceHouseNumber:address.houseNumber,invoicePostalCode:address.postalCode,
    invoiceCity:address.city,invoiceCountryCode:address.countryCode,
  }});
  await db.clubFinanceParty.createMany({data:[
    party(tenantId,"same-party",{supplier:true}),
    party(tenantId,"archived",{archived:true}),
    party(tenantId,"linked-member",{source:"member:"+memberId(tenantId,"adult"),identity:"member:"+memberId(tenantId,"adult")}),
    party(tenantId,"linked-sponsor",{source:"sponsor:"+sponsorId(tenantId),identity:"sponsor:"+sponsorId(tenantId)}),
    party(tenantId,"only-supplier",{customer:false,supplier:true}),
  ]});
  const invoices = [
    ["family","OPEN","member:"+memberId(tenantId,"adult"),114000,"2026-01-10","2026-02-01"],
    ["sponsor","OPEN","sponsor:"+sponsorId(tenantId),25000,"2026-02-01","2026-03-01"],
    ["settled","PAID","party:same-party",30000,"2026-02-01","2026-03-01"],
    ["voided","VOID","party:same-party",40000,"2026-02-01","2026-03-01"],
    ["manual-1","OPEN","manual:fictional same name",5000,"2025-12-31","2026-01-31"],
    ["manual-2","OPEN","manual:fictional same name",10000,"2026-01-01","2026-02-01"],
    ["dispatch","OPEN","party:same-party",2000,"2026-02-01","2026-03-01"],
  ];
  await db.clubInvoice.createMany({data:invoices.map(([key,status,target,total,issuedOn,dueOn],i)=>({
    id:tenantId+"-"+key,tenantId,number:"FICTION-"+String(i+1).padStart(3,"0"),batch:"fixture-"+key,target,
    reference:"fictional-reference-"+key,amountMinor:total*scale,status,issuedOn,dueOn,
    dispatch:key==="dispatch"?"fixture-in-progress":null,pdf:Buffer.from("fictional non-PDF fixture"),
    snapshot:{issuer:{iban:fictionAccount},debtor:{name:target.startsWith("manual:")?"Fictional same name":tenantId+" "+key,email:"fictional@example.invalid"},
      terms:{title:"Fictional "+key,service:"Fictional only"},...(key==="family"?{memberKeys:["adult","child1","child2"].map(suffix=>"member:"+memberId(tenantId,suffix))}:{})},
  }))});
  await db.clubInvoiceEvent.createMany({data:[
    {tenantId,invoiceId:tenantId+"-settled",actorId:"fixture-only",kind:"ISSUED",detail:tenantId+" fictional issued",createdAt:date("2026-02-01")},
    {tenantId,invoiceId:tenantId+"-settled",actorId:"fixture-only",kind:"PAID",detail:tenantId+" fictional recorded",createdAt:date("2026-02-04")},
  ]});
  await db.clubSupplierBill.createMany({data:[
    bill(tenantId,"pending-self","same-party","PENDING",60000*scale,"CHF"),
    bill(tenantId,"pending-other","same-party","PENDING",10000*scale,"EUR"),
    bill(tenantId,"approved","only-supplier","APPROVED",20000*scale,"CHF"),
    bill(tenantId,"paid","only-supplier","PAID",9000*scale,"CHF"),
    bill(tenantId,"void","only-supplier","VOID",12000*scale,"EUR"),
  ]});
  // These are deliberately invalid stored evidence placeholders, not connections.
  const linkId = tenantId+"-fictional-link";
  await db.clubBankLink.create({data:{id:linkId,tenantId,actorId:tenantId===localClub?"fictional-reader":"fictional-other",provider:"offline-fixture",bank:"Fictional bank",permission:"invalid-no-token",state:"ACTIVE",syncedAt:date("2026-03-01")}});
  const statement = (digest,asOf,balance,exceptions=[],account=fictionAccount) => ({tenantId,linkId,digest,asOf,balance,exceptions,account,suffix:"0000",applied:0,createdAt:date(asOf)});
  await db.clubBankStatement.createMany({data:[
    statement("old","2026-01-01",BigInt(12000*scale)),
    statement("latest","2026-02-01",BigInt(15000*scale)),
    statement("unmeasured","2026-03-01",null,[{reason:tenantId+" fictional unmatched",amount:5000*scale,number:null,reference:"fictional-reference-partial",date:"2026-03-01"}],"invalid-other-account"),
  ]});
}

export async function createOperationalFinanceFixture() {
  const fixture = await accessDatabase();
  try {
    await seed(fixture.db,localClub,1);
    await seed(fixture.db,foreignClub,10);
    // Deliberately malformed legacy relationship rows: correct tenant alone
    // cannot make a foreign person discoverable or a member of a local family.
    await fixture.db.personMembership.create({data:{id:"foreign-only-membership",tenantId:foreignClub,personId:memberId(localClub,"foreign-membership-only"),startsAt:date("2020-01-01")}});
    await fixture.db.guardianRelationship.create({data:{tenantId:localClub,childPersonId:memberId(localClub,"child1"),guardianPersonId:memberId(foreignClub,"adult")}});
    return fixture;
  } catch (error) {
    await fixture.close();
    throw error;
  }
}

// Fail immediately if any runtime reader starts writing or calls raw SQL.
const readMethods = new Set(["findMany","findUnique","findUniqueOrThrow","findFirst","findFirstOrThrow","count","aggregate","groupBy"]);
export function readOnlyFixtureClient(db) {
  return new Proxy({}, { get(_, name) {
    if(typeof name!=="string" || name.startsWith("$")) throw Error("Non-read database operation in offline Finance fixture");
    const model=db[name];
    if(!model) throw Error("Unknown offline Finance model: "+name);
    return new Proxy({}, { get(_,method){
      if(!readMethods.has(method)) throw Error("Non-read model operation in offline Finance fixture: "+String(method));
      return model[method].bind(model);
    }});
  }});
}
