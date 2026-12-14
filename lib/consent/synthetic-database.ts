import {createHash} from "node:crypto";
import {PrismaClient} from "@prisma/client";
import {PrismaPg} from "@prisma/adapter-pg";
import {Pool} from "pg";
let active:{binding:string;client:PrismaClient}|undefined;
/** Separate synthetic datastore: never reuse or replace the application's DATABASE_URL client. */
export function consentSyntheticDatabase(url:string){
 const binding=createHash("sha256").update(url).digest("hex");
 if(active){if(active.binding!==binding)throw Error("Synthetic database binding changed");return active.client;}
 const target=new URL(url);
 if(!["postgres:","postgresql:"].includes(target.protocol)||!target.hostname.endsWith(".neon.tech")||!/^sce_consent_acceptance_[a-z0-9_]+$/.test(decodeURIComponent(target.pathname.slice(1))))throw Error("Synthetic database unavailable");
 const pool=new Pool({connectionString:url,max:2,idleTimeoutMillis:10000,connectionTimeoutMillis:10000});
 const client=new PrismaClient({adapter:new PrismaPg(pool)});
 active={binding,client};return client;
}
