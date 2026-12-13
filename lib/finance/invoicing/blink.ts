import { request } from "node:https";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { isExternalSideEffectConfigured } from "@/lib/server/external-side-effect-policy";

const provider = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]+$/),
  name: z.string().min(1),
  origin: z.string().url(),
  institution: z.string().min(1).optional(),
  tenantIds: z.array(z.string().min(1)).optional(),
});
export function providers() {
  if (
    !isExternalSideEffectConfigured("club-banking", [
      "SCE_BLINK_PROVIDERS",
      "SCE_BLINK_CERT",
      "SCE_BLINK_KEY",
      "SCE_BLINK_CONSENT",
      "SCE_BLINK_AIS",
      "SCE_BLINK_CALLBACK",
    ]) ||
    process.env.SCE_BLINK_ENABLED !== "true"
  )
    return [];
  const banks = z
    .array(provider)
    .parse(JSON.parse(process.env.SCE_BLINK_PROVIDERS!));
  if (new Set(banks.map((b) => b.id)).size !== banks.length)
    throw Error("Provider configuration");
  return banks;
}
// New pilots stay closed until the operator enables specific tenant IDs.
export function unrestricted(p:z.infer<typeof provider>){
  return !p.tenantIds && !p.institution && !/raiffeisen/i.test(p.name+" "+p.id+" "+p.origin);
}
export function allowsTenant(p: z.infer<typeof provider>, tenantId: string) {
  if (!tenantId) return false;
  if (p.tenantIds) return p.tenantIds.includes(tenantId);
  return unrestricted(p);
}
export function providersForTenant(tenantId:string) {
  return providers().filter(p=>allowsTenant(p,tenantId));
}
function bank(id: string) {
  const value = providers().find((b) => b.id === id);
  if (!value) throw Error("Unavailable");
  return value;
}
type Link = { id: string; permission: string; provider: string };
type Caller = { ip: string; agent: string };
function call(
  id: string,
  method: string,
  path: string,
  caller: Caller,
  permission?: string,
  body?: object,
) {
  bank(id);
  const url = new URL(
    (permission ? process.env.SCE_BLINK_AIS : process.env.SCE_BLINK_CONSENT)! +
      path,
  );
  if (
    url.protocol !== "https:" ||
    !["api.six-group.com", "api-qa.np.six-group.com"].includes(url.hostname) ||
    url.username ||
    url.password
  )
    throw Error("Invalid bLink configuration");
  if (
    url.hostname === "api.six-group.com" &&
    process.env.VERCEL_ENV !== "production"
  )
    throw Error("Production only");
  return new Promise<{ text: string; cursor?: string }>((resolve, reject) => {
    const req = request(
      url,
      {
        method,
        signal: AbortSignal.timeout(9000),
        cert: Buffer.from(process.env.SCE_BLINK_CERT!, "base64"),
        key: Buffer.from(process.env.SCE_BLINK_KEY!, "base64"),
        headers: {
          "X-Correlation-ID": randomUUID(),
          "X-CorAPI-Target-ID": id,
          "User-Agent": "SportClubEvo/1.0",
          "X-PSU-IP-Address": caller.ip,
          "X-PSU-User-Agent": caller.agent,
          ...(permission ? { "Permission-ID": permission } : {}),
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
      },
      (res) => {
        if (!res.statusCode || res.statusCode < 200 || res.statusCode >= 300) {
          res.resume();
          reject(Error("Provider response"));
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("error", reject);
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > 4194304) res.destroy(Error("Statement too large"));
          else chunks.push(chunk);
        });
        res.on("end", () =>
          resolve({
            text: new TextDecoder("utf-8", { fatal: false }).decode(
              Buffer.concat(chunks),
            ),
            cursor: res.headers["x-next-cursor"]?.toString(),
          }),
        );
      },
    );
    req.on("error", reject);
    req.end(body ? JSON.stringify(body) : undefined);
  });
}
const permissionPath = (l: Link) =>
  "/permissions/" +
  encodeURIComponent(l.provider) +
  "/" +
  encodeURIComponent(l.id) +
  "/" +
  encodeURIComponent(l.permission);
export async function startPermission(
  id: string,
  providerId: string,
  email: string,
  caller: Caller,
) {
  const p = bank(providerId);
  const data = await call(
    p.id,
    "POST",
    "/permissions/" + p.id + "/" + id,
    caller,
    undefined,
    {
      username: email,
      scope: "urn:blink:xs2a:ais",
      externalReference: id,
      callback: process.env.SCE_BLINK_CALLBACK,
    },
  );
  const r = z
    .object({
      permissionId: z.string().uuid(),
      authorizationUri: z.string().url(),
    })
    .parse(JSON.parse(data.text));
  const url = new URL(r.authorizationUri);
  if (
    url.protocol !== "https:" ||
    url.origin !== p.origin ||
    url.username ||
    url.password
  )
    throw Error("Unexpected consent destination");
  return { ...r, bank: p.name };
}
export async function permissionValid(link: Link, caller: Caller) {
  const r = await call(link.provider, "GET", permissionPath(link), caller);
  const payload = JSON.parse(r.text);
  return (
    payload.status === "valid" &&
    payload.permissionId === link.permission &&
    payload.providerId === link.provider
  );
}
export async function revoke(link: Link, caller: Caller) {
  await call(link.provider, "DELETE", permissionPath(link), caller);
}

export function statementIds(raw: unknown) {
  const items = Array.isArray(raw)
    ? raw
    : z.object({ statements: z.array(z.unknown()) }).parse(raw).statements;
  return items.map((item) => {
    const obj = z
      .object({
        reportId: z.string().optional(),
        id: z.string().optional(),
        href: z.string().optional(),
      })
      .parse(item);
    const id = obj.reportId ?? obj.id ?? obj.href?.split("/").at(-1);
    return z
      .string()
      .regex(/^[A-Za-z0-9_-][A-Za-z0-9._-]{0,255}$/)
      .parse(id);
  });
}
export async function* statements(
  link: Link,
  from: string,
  to: string,
  caller: Caller,
) {
  const query = new URLSearchParams({ date_from: from, date_to: to });
  const path = "/iso20022/statements";
  for (let page = 0; page < 10; page++) {
    const result = await call(
      link.provider,
      "GET",
      path + "?" + query,
      caller,
      link.permission,
    );
    for (const id of statementIds(JSON.parse(result.text))) {
      const xml = (
        await call(
          link.provider,
          "GET",
          path + "/" + encodeURIComponent(id),
          caller,
          link.permission,
        )
      ).text;
      if (xml.includes("\uFFFD")) throw Error("Invalid statement encoding");
      yield xml;
    }
    if (!result.cursor) return;
    query.set("cursor", result.cursor);
  }
  throw Error("More statements available");
}
