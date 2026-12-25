import {describe,it,expect} from "vitest";
import {catalog,period,quote,type Tariff} from "../pricing";
import type {Contact,Terms} from "../model";
import {choices} from "../household";
const member={key:"member:a",age:24,groupLabels:["Adults","Training"]} as Contact;
const base:Tariff={name:"Club",amountMinor:12000,group:"Adults",min:null,max:null,discount:0,category:"",team:""};
const extra:Tariff={...base,kind:"Zusatz",group:"Training",name:"Training",amountMinor:2300};
function price(rules:Tariff[],service="2026/27"){
 return quote(member,{service} as Terms,{automatic:true,extras:[]},catalog.parse(rules),false);
}
describe("membership contributions",()=>{
 it("applies one base and matching supplements",()=>{
  expect(price([extra,base]).amountMinor).toBe(14300);
  expect(choices(member,[base,extra])[0].amountMinor).toBe(14300);
 });
 it("blocks ambiguous or missing base rules",()=>{
  expect(price([extra]).error).toBeTruthy();
  expect(price([base,{...extra,kind:"Grundbeitrag"}]).error).toBeTruthy();
 });
 it("never invoices exemptions",()=>{
  expect(price([{...base,kind:"Befreit",amountMinor:0}]).error).toBe("Beitragsfrei");
  expect(catalog.safeParse([{...base,amountMinor:0}]).success).toBe(false);
 });
 it("checks subscription periods",()=>{
  expect(period("Quartal","S","2026-04-01")).toBe("2026 Q2");
  expect(price([{...base,cycle:"Monat"}]).error).toBeTruthy();
  expect(price([{...base,cycle:"Monat"}],"2026-12").amountMinor).toBe(12000);
  expect(price([base,{...extra,cycle:"Jahr"}]).error).toBeTruthy();
 });
});