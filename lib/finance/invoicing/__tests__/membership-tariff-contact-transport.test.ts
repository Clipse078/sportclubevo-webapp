import {describe,expect,it} from "vitest";
import type {Contact} from "../model";
import {packInvoiceContacts,unpackInvoiceContacts} from "../contact-transport";

const base:Contact={key:"member:synthetic",name:"Synthetic Person",email:"",street:"",houseNumber:"",postalCode:"",city:"",countryCode:"CH"};
describe("compact invoice contact projection",()=>{
  it("round trips all fields, missing/empty/null/false values, identity order and authorized family links",()=>{
    const contacts:Contact[]=[
      {...base,billingAddressSource:"missing",billingEmailSource:"missing",billingLegacyAddress:false,categories:[],groupLabels:[],age:null,teams:[],imageUrl:null,family:false},
      {...base,key:"member:two",name:"Ä Team",email:"synthetic@example.test",street:"Synthetic street",houseNumber:"5",postalCode:"4000",city:"Basel",billingAddressSource:"register",billingEmailSource:"contact",billingLegacyAddress:true,categories:["ACTIVE","JUNIOR"],relatedKeys:["member:synthetic"],groupLabels:["Group A"],age:19,teams:[{id:"synthetic-team",name:"Team A"}],family:true,imageUrl:"/synthetic/avatar"},
      {...base,key:"sponsor:synthetic",billingAddressSource:"sponsor",billingEmailSource:"sponsor"},
      {...base,key:"party:synthetic"},
    ];
    const packed=JSON.parse(JSON.stringify(packInvoiceContacts(contacts)));
    expect(unpackInvoiceContacts(packed)).toStrictEqual(contacts);
    expect(unpackInvoiceContacts(contacts)).toBe(contacts);
    expect(unpackInvoiceContacts(packInvoiceContacts([]))).toEqual([]);
    expect(unpackInvoiceContacts(packed)[0]).not.toHaveProperty("relatedKeys");
  });
  it("reduces realistic repeated field overhead without dropping any recipient or invoice data",()=>{
    const contacts:Contact[]=Array.from({length:1000},(_,i)=>({...base,key:"member:"+i,name:"Synthetic member "+i,email:"synthetic-"+i+"@example.test",age:18+i%40,categories:["ACTIVE"],groupLabels:[],teams:[],imageUrl:null}));
    const packed=packInvoiceContacts(contacts);
    expect(JSON.stringify(packed).length).toBeLessThan(JSON.stringify(contacts).length*0.65);
    expect(unpackInvoiceContacts(JSON.parse(JSON.stringify(packed)))).toStrictEqual(contacts);
  });
});
