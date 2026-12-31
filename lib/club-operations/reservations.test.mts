import { describe, expect, it } from "vitest";
import { available, move, physicalAvailable, releaseStock, reserved, reserveStock, type Stock } from "./workflows";
import { book, stocktake, type Inventory } from "./inventory";

const stock = (): Stock => ({ total: 10, repair: 1, loans: { "team:existing": 2 } });
const article = (value: Stock): Inventory => ({title:"Bälle",category:"Training",location:"Lager",note:"",minimum:2,archived:false,stock:value,detail:""});
describe("exact request stock reservations (CR059)", () => {
  it("holds serviceable units without inventing a loan or changing physical stock", () => {
    const original=stock(), held=reserveStock(original,"request-a",5);
    expect(available(original)).toBe(7);
    expect(physicalAvailable(held)).toBe(7);
    expect(reserved(held)).toBe(5);
    expect(available(held)).toBe(2);
    expect(held.loans).toEqual(original.loans);
    expect(original.reservations).toBeUndefined();
    expect(() => reserveStock(held,"request-b",3)).toThrow();
    expect(() => reserveStock(held,"request-a",1)).toThrow();
  });
  it("rejects competing issue, damage, loss and stocktake against already reserved quantities", () => {
    const held=reserveStock(stock(),"request-a",5);
    expect(() => move(held,"issue",3,"team:other")).toThrow();
    expect(() => move(held,"damage",3)).toThrow();
    expect(() => move(held,"loss",3)).toThrow();
    expect(() => stocktake(article(held),4,"2026-12-31","Zählung")).toThrow();
    expect(available(stocktake(article(held),7,"2026-12-31","").stock)).toBe(2);
    expect(available(move(held,"receive",3))).toBe(5);
  });
  it("releases only the exact request and quantity before converting into custody", () => {
    const held=reserveStock(reserveStock(stock(),"request-a",3),"request-b",2);
    expect(() => releaseStock(held,"request-c",3)).toThrow();
    expect(() => releaseStock(held,"request-a",2)).toThrow();
    const released=releaseStock(held,"request-a",3);
    const issued=book(article(released),"issue",3,"team:one","2027-01-15","2026-12-31","","","","",{id:"allocation-a",teamSeasonId:"season-a",personId:"person-a"});
    expect(issued.stock.reservations).toEqual({"request-b":2});
    expect(issued.stock.loans["team:one"]).toBe(3);
    expect(available(issued.stock)).toBe(2);
    expect(issued.lots?.find(l=>l.holder==="team:one")?.custody?.id).toBe("allocation-a");
    expect(() => releaseStock(issued.stock,"request-a",3)).toThrow();
  });
  it("fails closed for malformed or oversubscribed persisted reservations", () => {
    for(const map of [{bad:0},{bad:-1},{bad:8},JSON.parse('{"__proto__":1}'),[]]){
      expect(() => available({...stock(),reservations:map as Record<string,number>})).toThrow();
    }
    expect(() => reserveStock(stock(),"constructor",1)).toThrow();
    expect(available(stock())).toBe(7);
  });
});
