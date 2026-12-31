import type { Contact } from "./model";

/**
 * Compact authorized contact projection at the fee desk's server/client boundary.
 * No additional lookup, permission grant, inference, normalization or cache.
 * Preserve all declared contact fields; omit only undefined optional values.
 */
type Meta = {
  a?: Contact["billingAddressSource"]; e?: Contact["billingEmailSource"]; l?: boolean;
  c?: string[]; r?: string[]; g?: string[]; n?: number|null;
  t?: {id:string;name:string}[]; f?: boolean; i?: string|null;
};
type ContactWireRow = [
  key:string,name:string,email:string,street:string,houseNumber:string,postalCode:string,city:string,countryCode:string,meta:Meta
];
export type PackedInvoiceContacts = {version:1;rows:ContactWireRow[]};

export function packInvoiceContacts(contacts:readonly Contact[]):PackedInvoiceContacts{
  return {version:1,rows:contacts.map(c=>[
    c.key,c.name,c.email,c.street,c.houseNumber,c.postalCode,c.city,c.countryCode,{
      ...(c.billingAddressSource!==undefined?{a:c.billingAddressSource}:{}),
      ...(c.billingEmailSource!==undefined?{e:c.billingEmailSource}:{}),
      ...(c.billingLegacyAddress!==undefined?{l:c.billingLegacyAddress}:{}),
      ...(c.categories!==undefined?{c:c.categories}:{}),
      ...(c.relatedKeys!==undefined?{r:c.relatedKeys}:{}),
      ...(c.groupLabels!==undefined?{g:c.groupLabels}:{}),
      ...(c.age!==undefined?{n:c.age}:{}),
      ...(c.teams!==undefined?{t:c.teams}:{}),
      ...(c.family!==undefined?{f:c.family}:{}),
      ...(c.imageUrl!==undefined?{i:c.imageUrl}:{}),
    }
  ])};
}

export function unpackInvoiceContacts(contacts:Contact[]|PackedInvoiceContacts):Contact[]{
  if(Array.isArray(contacts))return contacts;
  if(contacts.version!==1)throw Error("Unsupported invoice contact projection");
  return contacts.rows.map(([key,name,email,street,houseNumber,postalCode,city,countryCode,m])=>({
    key,name,email,street,houseNumber,postalCode,city,countryCode,
    ...(m.a!==undefined?{billingAddressSource:m.a}:{}),
    ...(m.e!==undefined?{billingEmailSource:m.e}:{}),
    ...(m.l!==undefined?{billingLegacyAddress:m.l}:{}),
    ...(m.c!==undefined?{categories:m.c}:{}),
    ...(m.r!==undefined?{relatedKeys:m.r}:{}),
    ...(m.g!==undefined?{groupLabels:m.g}:{}),
    ...(m.n!==undefined?{age:m.n}:{}),
    ...(m.t!==undefined?{teams:m.t}:{}),
    ...(m.f!==undefined?{family:m.f}:{}),
    ...(m.i!==undefined?{imageUrl:m.i}:{}),
  }));
}
