import "server-only";
import { createHash } from "node:crypto";

const labels = {
  sponsoring: "Sponsoring", warteliste: "Warteliste", finanzen: "Finanzen",
  mitgliedschaft: "Mitgliedschaft", veranstaltungen: "Veranstaltungen", kommunikation: "Kommunikation",
} as const;

// Only server-loaded tenants. Never use a visible alias as inbound routing proof.
export function moduleIdentity(tenant: {id:string; key:string; name:string}, moduleKey:keyof typeof labels) {
  if (!Object.hasOwn(labels,moduleKey) || !tenant.id ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(tenant.key) ||
      tenant.key.length+1+moduleKey.length>64 || !tenant.name.trim() ||
      tenant.name.length>90 || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}<>"\\@,;:()[\]]/u.test(tenant.name)) return null;
  const emailAddress = tenant.key+"."+moduleKey+"@mail.sportclubevo.com";
  const displayName = tenant.name.trim()+" | "+labels[moduleKey];
  const formattedFrom = displayName+" <"+emailAddress+">";
  const senderIdentityId = "sce-module-"+createHash("sha256").update(JSON.stringify([tenant.id,moduleKey,formattedFrom])).digest("hex");
  return {senderIdentityId,displayName,emailAddress,formattedFrom};
}
