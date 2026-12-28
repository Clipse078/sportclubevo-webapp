import { documentContent } from "@/lib/sponsoring/document-content";
import { declaredFormat, documentCategories } from "@/lib/sponsoring/document-formats";
import { prisma } from "@/lib/db/prisma";
import { currentDocumentGrant,documentAccess } from "@/lib/sponsoring/document-access";
import { writePrivateDocumentChange } from "@/lib/sponsoring/document-change";
import { MAX_SPONSOR_PDF_BYTES, readPrivateDocumentForm } from "@/lib/sponsoring/private-document-form";
import { createHash, randomUUID } from "node:crypto";
type Context = {params:Promise<{id:string}>};
const hash = (b:Uint8Array)=>createHash("sha256").update(b).digest("hex");
const fail = (message="Nicht verfügbar",status=404)=>new Response(message,{status,headers:{"Cache-Control":"private, no-store","Content-Type":"text/plain; charset=utf-8"}});
export async function GET(req:Request,ctx:Context) {
  const a=await documentAccess();
  if(!a) return fail();
  const {id}=await ctx.params, file=new URL(req.url).searchParams.get("file");
  if(!file || !/^[\w-]{1,110}$/.test(file) || new URL(req.url).searchParams.getAll("file").length!==1) return fail();
  try {
    const [row]=await prisma.$queryRaw<{payload:Uint8Array;digest:string}[]>
      `SELECT d.payload,d.digest FROM "SponsorPrivateDocument" d JOIN "SponsorOrganisation" s ON s.id=d.sponsor AND s."tenantId"=d.tenant
        WHERE d.tenant=${a.tenant.id} AND d.sponsor=${id} AND d.id=${file} AND s.status='ACTIVE' AND d.archived IS NULL AND d.scan='CLEAN' AND d."scannedDigest"=d.digest AND octet_length(d.payload) BETWEEN 8 AND 3145728`;
    if(!row || row.payload.byteLength<8 || row.payload.byteLength>MAX_SPONSOR_PDF_BYTES || hash(row.payload)!==row.digest||!await currentDocumentGrant(a.tenant.id,a.userId)) return fail();
    const format=await documentContent(row.payload);
    if(!format)return fail();
    // Reading, hashing and rechecking the role may outlive the file's active
    // status. Verify the exact approved digest again without refetching the document.
    const [release]=await prisma.$queryRaw<{allowed:boolean}[]>
      `SELECT TRUE AS allowed FROM "SponsorPrivateDocument" d
        JOIN "SponsorOrganisation" s ON s.id=d.sponsor AND s."tenantId"=d.tenant
        WHERE d.tenant=${a.tenant.id} AND d.sponsor=${id} AND d.id=${file} AND d.digest=${row.digest}
          AND s.status='ACTIVE' AND d.archived IS NULL AND d.scan='CLEAN' AND d."scannedDigest"=d.digest`;
    if(release?.allowed!==true || !await currentDocumentGrant(a.tenant.id,a.userId)) return fail();
    return new Response(new Uint8Array(row.payload),{headers:{"Content-Type":format.mime,"Content-Disposition":'attachment; filename="Dokument-'+row.digest.slice(0,12)+'.'+format.ext+'"',"X-Content-Type-Options":"nosniff","Cache-Control":"private, no-store","Content-Security-Policy":"sandbox"}});
  } catch { return fail(); }
}
export async function POST(req:Request,ctx:Context) {
  const url=new URL(req.url);
  if(req.headers.get("origin")!==url.origin) return fail();
  const a=await documentAccess();
  if(!a) return fail();
  const {id}=await ctx.params,t=a.tenant.id;
  try {
    if(!await prisma.sponsorOrganisation.findFirst({where:{id,tenantId:t,status:"ACTIVE"},select:{id:true}})) return fail();
  } catch { return fail(); }
  const form=await readPrivateDocumentForm(req);
  if(!form.ok)return fail(form.status===413?"Dateigrösse prüfen":"Eingaben prüfen",form.status);
  const data=form.data;
  if(data.getAll("action").length!==1)return fail("Eingaben prüfen",400);
  const allowed=data.get("action")==="add"?["action","pdf","title","category"]:["action","file"];
  if(Array.from(data.keys()).some(key=>!allowed.includes(key))||allowed.some(key=>data.getAll(key).length!==1))
    return fail("Eingaben prüfen",400);
  const action=data.get("action"),file=data.get("file");
  let changed:Awaited<ReturnType<typeof writePrivateDocumentChange>>="conflict";
  try {
    if(action==="add"){
      const pdf=data.get("pdf"),title=String(data.get("title")??"").trim(),category=String(data.get("category"));
      if(typeof data.get("title")!=="string"||!title||title.length>100||/[\u0000-\u001f\u202a-\u202e\u2066-\u2069]/.test(title)||!documentCategories.includes(category)
        ||!(pdf instanceof File)||pdf.size<8||pdf.size>MAX_SPONSOR_PDF_BYTES||!declaredFormat(pdf)) return fail("Titel und Datei prüfen",400);
      const bytes=Buffer.from(await pdf.arrayBuffer());
      const format=await documentContent(bytes);
      if(!format || format.mime!==declaredFormat(pdf))return fail("Dateiformat prüfen",400);
      const documentId=randomUUID();
      changed=await writePrivateDocumentChange(t,a.userId,documentId,"uploaded",tx=>tx.$executeRaw`INSERT INTO "SponsorPrivateDocument"(id,tenant,sponsor,title,category,payload,digest,author)
        SELECT ${documentId},${t},${id},${title},${category},${bytes},${hash(bytes)},${a.userId}
        FROM "SponsorOrganisation" WHERE id=${id} AND "tenantId"=${t} AND status='ACTIVE' ON CONFLICT DO NOTHING`);
    }else if(typeof file==="string" && /^[\w-]{1,110}$/.test(file) && (action==="archive"||action==="restore")){
      changed=await writePrivateDocumentChange(t,a.userId,file,action==="archive"?"archived":"restored",tx=>tx.$executeRaw`UPDATE "SponsorPrivateDocument" SET archived=${action==="archive"?new Date():null},"archivedBy"=${action==="archive"?a.userId:null}
        WHERE id=${file} AND sponsor=${id} AND tenant=${t} AND EXISTS (
          SELECT 1 FROM "SponsorOrganisation" WHERE id=${id} AND "tenantId"=${t} AND status='ACTIVE'
        ) AND (archived IS NULL)=${action==="archive"}`);
    }
  } catch { return fail("Speichern fehlgeschlagen. Bitte Bestand prüfen.",409); }
  if(changed==="denied")return fail();
  if(changed!=="changed")return fail("Dokument bereits vorhanden oder geändert.",409);
  if(req.headers.get("X-SCE-Document-Request")==="inline"){
    return new Response(null,{status:204,headers:{"Cache-Control":"private, no-store"}});
  }
  return Response.redirect(new URL("/dashboard/sponsoring/"+encodeURIComponent(id)+"?bereich=dokumente",url),303);
}
