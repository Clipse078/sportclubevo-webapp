// Signed-in CR069 verification against the local, isolated PostgreSQL fixture.
import {mkdirSync} from "node:fs";
import assert from "node:assert/strict";
import {PrismaClient} from "@prisma/client";
import {PrismaPg} from "@prisma/adapter-pg";
import {Pool} from "pg";
import {chromium, type Browser, type Page} from "playwright";
import {assertSafeVerificationDatabase, assertVerificationMutationAuthorized} from "@/lib/test/safe-verification-database";
import {hashPassword} from "@/lib/auth/password";
import {SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId} from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";

const base="http://127.0.0.1:3000", path="/dashboard/workspace";
const folderId="knowledge-fixture-folder", hiddenId="knowledge-fixture-hidden-folder";
const password=process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
assert(password && process.env.APP_ENV==="local" && process.env.CI==="true");
assertVerificationMutationAuthorized();
const url=assertSafeVerificationDatabase();
assert.equal(process.env.DATABASE_URL,url);
assert.equal(process.env.DIRECT_URL,url);
const pool=new Pool({connectionString:url});
const db=new PrismaClient({adapter:new PrismaPg(pool)});
const reader="knowledge-fixture-reader", denied="knowledge-fixture-denied";
const account=(id:string)=>id+"@example.test";
async function login(page:Page,id:string){
  const csrf=await page.request.get(base+"/api/auth/csrf");
  assert(csrf.ok());
  const response=await page.request.post(base+"/api/auth/callback/credentials",{form:{csrfToken:(await csrf.json()).csrfToken,email:account(id),password:password!,json:"true"}});
  assert(response.ok());
  const session=await page.request.get(base+"/api/auth/session");
  assert.equal((await session.json())?.user?.email,account(id));
}

// Only synthetic, isolated fixture pixels; no credentials, live club data or links.
async function recordVisual(page:Page,label:string){
  assert.equal(new URL(page.url()).origin,base);
  let image=await page.screenshot({type:"jpeg",quality:72});
  if(image.length>140000)image=await page.screenshot({type:"jpeg",quality:50});
  assert(image.length<=180000,"Bounded synthetic workspace visual evidence");
  const data=image.toString("base64");
  const chunks=data.match(/.{1,6000}/g)??[];
  for(const [i,chunk] of chunks.entries())console.log("SCE_WORKSPACE_VISUAL "+label+" "+(i+1)+"/"+chunks.length+" "+chunk);
}
async function verifyBatchMove(browser:Browser, deniedPage:Page) {
  const editor="knowledge-fixture-editor";
  const editorRole=await db.role.create({data:{key:"knowledge-fixture-editor-role",name:"Synthetic knowledge editor",scope:"TENANT",tenantId}});
  for(const key of ["workspace.view","workspace.manage"]){
    const permission=await db.permission.findUniqueOrThrow({where:{key}});
    await db.rolePermission.create({data:{roleId:editorRole.id,permissionId:permission.id}});
  }
  await db.user.create({data:{id:editor,email:account(editor),firstName:"Synthetic",lastName:"Editor",passwordHash:await hashPassword(password!),tenantId}});
  await db.tenantMembership.create({data:{tenantId,userId:editor,isActive:true}});
  await db.userRole.create({data:{tenantId,userId:editor,roleId:editorRole.id}});
  await db.person.create({data:{id:editor+"-person",tenantId,userId:editor,firstName:"Synthetic",lastName:"Editor"}});
  const source1="knowledge-move-source1",source2="knowledge-move-source2",source3="knowledge-move-source3",target="knowledge-move-target",wider="knowledge-move-wider";
  for(const [id,name] of [[source1,"Synthetic move desktop"],[source2,"Synthetic move mobile"],[source3,"Synthetic move partial"],[target,"Synthetic move target"],[wider,"Synthetic move wider"]]){
    await db.workspaceFolder.create({data:{id,tenantId,name,accessInheritanceMode:"EXPLICIT"}});
    await db.workspaceAccessGrant.create({data:{tenantId,folderId:id,resourceType:"FOLDER",subjectType:"PERSON",personId:editor+"-person",accessLevel:"EDIT"}});
  }
  await db.workspaceAccessGrant.create({data:{tenantId,folderId:wider,resourceType:"FOLDER",subjectType:"PERSON",personId:denied+"-person",accessLevel:"VIEW"}});
  const rows=[
    ["knowledge-move-a","Desktop A",source1],["knowledge-move-b","Desktop B",source1],
    ["knowledge-move-c","Mobile A",source2],["knowledge-move-d","Mobile B",source2],
    ["knowledge-move-e","A partial",source3],["knowledge-move-f","B conflict",source3],["knowledge-move-g","C untouched",source3],
    ["knowledge-move-dup","B conflict",target],
    ["knowledge-move-reduce-a","Reduction A",wider],["knowledge-move-reduce-b","Reduction B",wider],
  ] as const;
  for(const [id,name,folderId] of rows)await db.workspaceDocument.create({data:{id,tenantId,name,folderId}});
  const page=await browser.newPage({viewport:{width:1440,height:900},locale:"de-CH"});
  await page.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
  await login(page,editor);
  // The closed inspector must not mount privileged management controls. Its
  // real authorized actions remain available when explicitly opened.
  for(const width of [390,1440]){
    await page.setViewportSize({width,height:900});
    await page.goto(base+path+"?folder="+source1);
    await page.getByText("Desktop A",{exact:true}).waitFor();
    const actions=page.getByRole("button",{name:"Ordneraktionen anzeigen",exact:true});
    assert.equal(await actions.count(),0);
    const start=performance.now();
    if(width===390)await page.getByRole("button",{name:"Detailbereich öffnen",exact:true}).click();
    else await page.getByTestId("workspace-inspector-toggle").click();
    await actions.waitFor();
    assert(performance.now()-start<=1000,"Deferred authorized folder actions acknowledgment exceeded 1s");
    await actions.click();
    const menu=page.getByRole("menu",{name:"Ordneraktionen anzeigen"});
    await menu.getByRole("menuitem",{name:"Umbenennen",exact:true}).waitFor();
    await menu.getByRole("menuitem",{name:"Verschieben",exact:true}).waitFor();
    await page.keyboard.press("Escape");
    await menu.waitFor({state:"hidden"});
    if(width===390){
      const inspector=page.getByRole("dialog",{name:"Details",exact:true});
      if(await inspector.isVisible())await inspector.getByRole("button",{name:"Schließen",exact:true}).click();
    }else if(await actions.isVisible())await page.getByTestId("workspace-inspector-toggle").click();
    await actions.waitFor({state:"detached"});
  }
  const getFolder=async(id:string)=>(await db.workspaceDocument.findUniqueOrThrow({where:{id},select:{folderId:true}})).folderId;
  const auditCount=async(ids:string[])=>db.auditLog.count({where:{tenantId,action:"WORKSPACE_DOCUMENT_MOVED",entityId:{in:ids},actorUserId:editor}});
  const openBatch=async(folder:string,count:number)=>{
    await page.goto(base+path+"?folder="+folder);
    await page.getByRole("combobox",{name:"Dateien sortieren"}).selectOption("name");
    await page.getByRole("button",{name:"Mehrfachauswahl",exact:true}).click();
    const bulk=page.getByTestId("workspace-bulk-selection");
    await bulk.getByRole("button",{name:"Alle Treffer auswählen",exact:true}).click();
    await bulk.getByText(count+" Dateien ausgewählt",{exact:true}).waitFor();
    const openStarted=performance.now();
    await bulk.getByRole("button",{name:"Dateien verschieben",exact:true}).click();
    const dialog=page.getByRole("dialog",{name:count+" Dateien verschieben",exact:true});
    await dialog.waitFor();
    const openMs=performance.now()-openStarted;
    assert(openMs<=1000,"Batch dialog acknowledgment exceeded 1s");
    console.log("Batch dialog acknowledgment ms: "+Math.round(openMs));
    return dialog;
  };
  for(const [width,source,ids] of [[1440,source1,["knowledge-move-a","knowledge-move-b"]],[390,source2,["knowledge-move-c","knowledge-move-d"]]] as const){
    await page.setViewportSize({width,height:900});
    const dialog=await openBatch(source,2);
    if(width===1440){
      // Check the real server response before the UI assertion: both preview and write
      // must reject a destination with an additional recipient, at equal predicate count.
      const impact=await page.request.post(base+"/api/workspace/documents/"+ids[0]+"/move-impact",{data:{folderId:wider,expectedSourceFolderId:source}});
      assert.equal(impact.status(),200,await impact.text());
      const deniedImpact=await impact.json();
      assert.equal(deniedImpact.allowed,false,JSON.stringify(deniedImpact));
      assert.equal(deniedImpact.impact.outcome,"DENIED_ACCESS_WIDENING");
      const rejected=await page.request.post(base+"/api/workspace/documents/"+ids[0]+"/move",{data:{folderId:wider,expectedSourceFolderId:source}});
      assert.equal(rejected.status(),403,await rejected.text());
      assert.equal(await getFolder(ids[0]),source);
      assert.equal(await auditCount([...ids]),0);
      console.log("Real move ACL: preview and write both reject additional recipient, no audit or DB mutation.");
      await dialog.getByLabel("Zielordner",{exact:true}).selectOption(wider);
      await dialog.getByRole("button",{name:"Zugriff prüfen",exact:true}).click();
      await dialog.getByText("Mindestens eine Datei kann nicht verschoben werden. Es wurden keine Dateien verschoben.",{exact:true}).waitFor().catch(async error=>{console.log("Denied preview dialog: "+await dialog.innerText());await page.screenshot({path:".tmp/knowledge-discovery-auth/move-denial-failure.png",fullPage:true});throw error;});
      assert.equal(await dialog.getByRole("button",{name:"Verschieben bestätigen",exact:true}).count(),0);
      for(const id of ids)assert.equal(await getFolder(id),source);
    }
    await dialog.getByLabel("Zielordner",{exact:true}).selectOption(target);
    await dialog.getByRole("button",{name:"Zugriff prüfen",exact:true}).click();
    await dialog.getByText("Zugriff für 2 Dateien geprüft.",{exact:true}).waitFor();
    for(const id of ids)assert.equal(await getFolder(id),source);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),"Batch move overflow "+width);
    // Assert actual painted footer geometry; Playwright auto-scrolling on click
    // previously obscured a full-height mobile dialog clipped by overlay gutters.
    const sizes=width===390?[{width:320,height:640},{width:390,height:900},{width:430,height:932}]:[{width,height:900}];
    for(const size of sizes){
      await page.setViewportSize(size);
      await dialog.evaluate(async el=>{
        await Promise.all((el.parentElement?.getAnimations({subtree:true})??[]).map(animation=>animation.finished.catch(()=>undefined)));
      });
      for(const name of ["Abbrechen","Verschieben bestätigen"]){
        const target=dialog.getByRole("button",{name,exact:true});
        const geometry=await target.evaluate(el=>{
          const rect=el.getBoundingClientRect(),panel=el.closest('[role="dialog"]')?.getBoundingClientRect();
          const hit=document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2);
          return {button: {top:rect.top,bottom:rect.bottom,left:rect.left,right:rect.right,width:rect.width,height:rect.height},
            panel:panel?{top:panel.top,bottom:panel.bottom,left:panel.left,right:panel.right}:null,
            viewport:{width:innerWidth,height:innerHeight},hit:hit===el||!!hit&&el.contains(hit)};
        });
        assert(geometry.panel&&geometry.panel.top>=-1&&geometry.panel.bottom<=geometry.viewport.height+1&&geometry.panel.left>=-1&&geometry.panel.right<=geometry.viewport.width+1,"Dialog outside content viewport "+JSON.stringify({name,size,geometry}));
        assert(geometry.button.top>=0&&geometry.button.bottom<=geometry.viewport.height+1&&geometry.button.left>=0&&geometry.button.right<=geometry.viewport.width+1&&geometry.button.height>=(size.width<768?44:36)&&geometry.button.width>=44&&geometry.hit,"Footer action clipped or obscured "+JSON.stringify({name,size,geometry}));
        console.log("SCE_WORKSPACE_DIALOG_GEOMETRY "+JSON.stringify({name,size,geometry}));
      }
    }
    await page.setViewportSize({width,height:900});
    await page.screenshot({path:".tmp/knowledge-discovery-auth/move-confirm-"+width+".png",fullPage:true});
      await recordVisual(page,"move-confirm-"+width);
    await dialog.getByRole("button",{name:"Verschieben bestätigen",exact:true}).click();
    await dialog.getByText("2 von 2 Dateien verschoben.",{exact:true}).waitFor();
    for(const id of ids)assert.equal(await getFolder(id),target);
    assert.equal(await auditCount([...ids]),2);
    await dialog.getByRole("button",{name:"Schliessen und aktualisieren",exact:true}).click();
    await dialog.waitFor({state:"hidden"});
  }
  // Removing a real OR audience is a reduction even though each path has one predicate.
  await deniedPage.goto(base+path+"?folder="+wider);
  await deniedPage.getByText("Reduction A",{exact:true}).first().waitFor();
  const reduction=await openBatch(wider,2);
  await reduction.getByLabel("Zielordner",{exact:true}).selectOption(target);
  await reduction.getByRole("button",{name:"Zugriff prüfen",exact:true}).click();
  await reduction.getByText("Zugriff für 2 Dateien geprüft.",{exact:true}).waitFor();
  await reduction.getByText("Bei 2 Dateien kann sich der Zugriff verringern.",{exact:true}).waitFor();
  await reduction.getByRole("button",{name:"Verschieben bestätigen",exact:true}).click();
  await reduction.getByText("2 von 2 Dateien verschoben.",{exact:true}).waitFor();
  assert.equal(await auditCount(["knowledge-move-reduce-a","knowledge-move-reduce-b"]),2);
  await reduction.getByRole("button",{name:"Schliessen und aktualisieren",exact:true}).click();
  await deniedPage.goto(base+path+"?document=knowledge-move-reduce-a");
  assert.equal(await deniedPage.getByText("Reduction A",{exact:true}).count(),0);
  assert.equal(await deniedPage.getByTestId("workspace-document-inspector").count(),0);
  console.log("Real move ACL: precise reduction warning and prior recipient denied after confirmed narrowing.");
  // Same-file visibility/authorization cannot be inferred or widened by the batch preview or write.
  for(const endpoint of ["move-impact","move"]){
    const response=await deniedPage.request.post(base+"/api/workspace/documents/knowledge-move-e/"+endpoint,{data:{folderId:target,expectedSourceFolderId:source3}});
    assert([403,404].includes(response.status()));
  }
  const stale=await page.request.post(base+"/api/workspace/documents/knowledge-move-a/move",{data:{folderId:source2,expectedSourceFolderId:source1}});
  assert.equal(stale.status(),409);
  assert.equal(await getFolder("knowledge-move-a"),target);
  assert.equal(await auditCount(["knowledge-move-a"]),1);
  // A conflict that occurs on execution leaves later files untouched and no duplicate audit.
  const partial=await openBatch(source3,3);
  await partial.getByLabel("Zielordner",{exact:true}).selectOption(target);
  await partial.getByRole("button",{name:"Zugriff prüfen",exact:true}).click();
  await partial.getByText("Zugriff für 3 Dateien geprüft.",{exact:true}).waitFor();
  await partial.getByRole("button",{name:"Verschieben bestätigen",exact:true}).click();
  await partial.getByText("1 von 3 Dateien verschoben.",{exact:true}).waitFor();
  await partial.getByText("Nicht verschoben: B conflict. Der Vorgang wurde gestoppt.",{exact:true}).waitFor();
  await partial.getByText("1 Datei nicht bearbeitet.",{exact:true}).waitFor();
  assert.equal(await getFolder("knowledge-move-e"),target);
  assert.equal(await getFolder("knowledge-move-f"),source3);
  assert.equal(await getFolder("knowledge-move-g"),source3);
  assert.equal(await auditCount(["knowledge-move-e","knowledge-move-f","knowledge-move-g"]),1);
  await page.screenshot({path:".tmp/knowledge-discovery-auth/move-partial-390.png",fullPage:true});
  console.log("Real authenticated CR073 batch move: 1440/390 preview and explicit confirmation, no widening, denied account, stale source, partial conflict, exact audit and DB state verified.");
}

async function main(){
  const role=await db.role.create({data:{key:"knowledge-fixture-role",name:"Synthetic knowledge viewer",scope:"TENANT",tenantId}});
  const permission=await db.permission.findUniqueOrThrow({where:{key:"workspace.view"}});
  await db.rolePermission.create({data:{roleId:role.id,permissionId:permission.id}});
  for(const id of [reader,denied]){
    await db.user.create({data:{id,email:account(id),firstName:"Synthetic",lastName:"Knowledge viewer",passwordHash:await hashPassword(password!),tenantId}});
    await db.tenantMembership.create({data:{tenantId,userId:id,isActive:true}});
    await db.userRole.create({data:{tenantId,userId:id,roleId:role.id}});
    await db.person.create({data:{id:id+"-person",tenantId,userId:id,firstName:"Synthetic",lastName:"Reader"}});
  }
  await db.workspaceFolder.createMany({data:[
    {id:folderId,tenantId,name:"Synthetic Vorstand",accessInheritanceMode:"EXPLICIT"},
    {id:hiddenId,tenantId,name:"Synthetic Hidden Folder",accessInheritanceMode:"EXPLICIT"},
    {id:"knowledge-fixture-child",tenantId,parentId:folderId,name:"Übersicht Archiv"},
  ]});
  await db.workspaceAccessGrant.create({data:{tenantId,folderId,resourceType:"FOLDER",subjectType:"PERSON",personId:reader+"-person",accessLevel:"VIEW"}});
  for(const [id,name,folder,filename,mimeType] of [
    ["knowledge-fixture-pdf","Protokoll 10",folderId,"Übersicht.pdf","application/pdf"],
    ["knowledge-fixture-image","Protokoll 2",folderId,"Bild.png","image/png"],
    ["knowledge-fixture-child-pdf","Protokoll Archiv","knowledge-fixture-child","Übersicht Archiv.pdf","application/pdf"],
    ["knowledge-fixture-hidden","Synthetic Hidden File",hiddenId,"Hidden.pdf","application/pdf"],
    ["knowledge-fixture-direct","Direct access document",null,"Direct.pdf","application/pdf"],
  ] as const){
    await db.workspaceDocument.create({data:{id,tenantId,name,folderId:folder}});
    const version=await db.workspaceDocumentVersion.create({data:{tenantId,documentId:id,versionNumber:1,filename,mimeType,sizeBytes:100,storageKey:"synthetic-fixture/"+id}});
    await db.workspaceDocument.update({where:{id},data:{currentVersionId:version.id}});
  }
  await db.workspaceDocument.update({where:{id:"knowledge-fixture-direct"},data:{accessInheritanceMode:"EXPLICIT"}});
  await db.workspaceAccessGrant.create({data:{tenantId,documentId:"knowledge-fixture-direct",resourceType:"DOCUMENT",subjectType:"PERSON",personId:reader+"-person",accessLevel:"VIEW"}});
  await db.workspaceFavorite.createMany({data:[
    {tenantId,userId:reader,resourceType:"DOCUMENT",documentId:"knowledge-fixture-pdf"},
    {tenantId,userId:reader,resourceType:"DOCUMENT",documentId:"knowledge-fixture-hidden"},
  ]});
  mkdirSync(".tmp/knowledge-discovery-auth",{recursive:true});
  const browser=await chromium.launch({headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900},locale:"de-CH"});
    page.setDefaultTimeout(30000);
    await page.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(page,reader);
    await page.goto(base+path+"?folder="+folderId);
    const files=page.getByRole("searchbox",{name:"Dateien in diesem Ordner suchen",exact:true});
    const readOnly=page.getByTestId("workspace-folder-read-only");
    await readOnly.waitFor({state:"visible"});
    assert((await readOnly.textContent())?.includes("Nur lesen"));
    assert((await readOnly.getAttribute("title"))?.includes("Keine Bearbeitungsberechtigung"));
    assert.equal(await page.getByRole("toolbar",{name:"Workspace-Aktionen",exact:true}).count(),0);
    const folders=page.getByRole("searchbox",{name:"Ordner suchen",exact:true});
    await files.waitFor();await folders.waitFor();
    // Shared deferred notification utility remains functional on the real reader shell.
    for(const width of [390,1440]){
      await page.setViewportSize({width,height:900});
      const bell=page.getByRole("button",{name:/^Benachrichtigungen/});
      await bell.waitFor();
      assert.equal(await bell.getAttribute("aria-expanded"),"false");
      await bell.click();
      await page.getByRole("heading",{name:"Benachrichtigungen",exact:true}).waitFor();
      assert(await page.getByRole("link",{name:"Alle Benachrichtigungen"}).isVisible());
      await bell.press("Escape");
      await page.getByRole("heading",{name:"Benachrichtigungen",exact:true}).waitFor({state:"hidden"});
      assert.equal(await bell.getAttribute("aria-expanded"),"false");
    }
    // Grid geometry is responsive even before matchMedia hydration; no
    // viewport-specific inline grid templates or hidden gutter on tablet.
    for(const width of [1440,1024,390,320]){
      await page.setViewportSize({width,height:900});
      const grid=page.getByTestId("workspace-three-pane-layout");
      const geometry=await grid.evaluate(el=>({
        inline:(el as HTMLElement).style.gridTemplateColumns,
        columns:getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length,
        fit:document.documentElement.scrollWidth<=innerWidth+1,
      }));
      assert.equal(geometry.inline,"",JSON.stringify({width,geometry}));
      assert.equal(geometry.columns,width>=1024?3:1,JSON.stringify({width,geometry}));
      assert(geometry.fit,JSON.stringify({width,geometry}));
      const tier=width>=1280?4:width>=1024?3:width>=768?2:width>=640?1:0;
      const table=page.locator('[role="grid"][data-workspace-column-tier="'+tier+'"]');
      await table.waitFor();
      const counts=await table.evaluate(el=>({headers:el.querySelectorAll("thead th").length,rows:Array.from(el.querySelectorAll("tbody tr")).map(row=>row.querySelectorAll("td").length)}));
      assert(counts.rows.length>0&&counts.rows.every(c=>c===counts.headers),JSON.stringify({width,counts}));
      if(width<640)assert.equal(counts.headers,3,"Phone mounts only the file, name and action cells");
      if(width===1440)assert(counts.headers>=6,"Desktop retains its default visible metadata columns");
    }
    // Mobile file actions remain visible, adequately sized and complete even
    // on a narrow browser whose pointer is not reported as coarse.
    for (const width of [390,320]) {
      await page.setViewportSize({width,height:900});
      const row=page.getByRole("row").filter({hasText:"Protokoll 10"});
      const menuButton=row.getByRole("button",{name:"Aktionen für Protokoll 10",exact:true});
      const favorite=row.getByTestId("workspace-favorite-toggle");
      await menuButton.waitFor();await favorite.waitFor();
      for(const control of [menuButton,favorite]){
        const box=await control.boundingBox();
        assert(box&&box.width>=44&&box.height>=44,"Mobile row action target at "+width);
        const visual=await control.evaluate(el=>{
          let opacity=1;
          const dimmed:{tag:string;opacity:number;classes:string}[]=[];
          for(let node:Element|null=el;node;node=node.parentElement){const value=Number(getComputedStyle(node).opacity);opacity*=value;if(value<.95)dimmed.push({tag:node.tagName,opacity:value,classes:String(node.className)});}
          return {opacity,width:innerWidth,disabled:(el as HTMLButtonElement).disabled,dimmed,controlClass:el.className,parentClass:el.parentElement?.className};
        });
        assert(visual.opacity>=.95,JSON.stringify({action:"mobile row control must remain visible",...visual}));
      }
      // Wait for the actual authorised favorite read, not just related DOM visibility.
      await row.locator('[data-testid="workspace-favorite-toggle"]:enabled[aria-pressed="true"]').waitFor();
      assert.equal(await row.getByRole("button",{name:"Herunterladen",exact:true}).count(),0);
      const selectedBefore=await row.getAttribute("aria-selected");
      await menuButton.click();
      const menu=page.getByRole("menu",{name:"Aktionen für Protokoll 10",exact:true});
      await menu.waitFor();
      assert(await menu.getByRole("menuitem",{name:"Herunterladen",exact:true}).isEnabled());
      const menuFavorite=menu.getByRole("menuitem",{name:/Zu Favoriten|Aus Favoriten entfernen/});
      assert(await menuFavorite.isVisible());
      if(!(await menuFavorite.isEnabled()))await menu.locator('[role="menuitem"]:enabled').filter({hasText:/Zu Favoriten|Aus Favoriten entfernen/}).waitFor();
      assert(await menuFavorite.isEnabled(),"The menu favorite shares the direct control readiness guard");
      assert.equal(await row.getAttribute("aria-selected"),selectedBefore);
      await page.keyboard.press("Escape");
      await menu.waitFor({state:"hidden"});
      assert(await menuButton.evaluate(el=>el===document.activeElement));
    }
    await page.setViewportSize({width:1440,height:900});
    await folders.fill("ubersicht");
    await page.getByRole("link",{name:"Übersicht Archiv"}).waitFor();
    await folders.fill("");
    await files.fill("ubersicht");
    await page.getByText("1 von 2 Dokumenten",{exact:true}).waitFor();
    assert.equal(await page.getByText("Protokoll 2",{exact:true}).count(),0);
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:900});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),"Horizontal overflow at "+width);
      await page.evaluate(()=>window.scrollTo(0,0));
      await page.screenshot({path:".tmp/knowledge-discovery-auth/files-"+width+".png",fullPage:true});
      await recordVisual(page,"files-"+width);
    }
    // View preferences use switches in a non-modal dialog, not checkboxes in a menu.
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:900});
      const optionsTrigger=page.getByRole("button",{name:"Listenansicht anpassen",exact:true});
      await optionsTrigger.click();
      const preferences=page.getByRole("dialog",{name:"Listenansicht anpassen",exact:true});
      await preferences.waitFor();
      assert.equal(await preferences.getByRole("checkbox").count(),0);
      const initialDensity=preferences.getByRole("button").first();
      assert(await initialDensity.evaluate(el=>el===document.activeElement),"Visible preferences must receive initial focus immediately");
      // The portal must inherit the actual authenticated theme. A dark root
      // popup previously rendered the selected density in navy on navy.
      const theme=await optionsTrigger.evaluate(el=>{
        const shell=el.closest("[data-sce-theme]");
        return shell?{attribute:shell.getAttribute("data-sce-theme"),surface:getComputedStyle(shell).getPropertyValue("--surface").trim()}:null;
      });
      assert(theme&&theme.attribute==="white");
      assert.equal(await preferences.getAttribute("data-sce-theme"),theme.attribute);
      assert.equal(await preferences.evaluate(el=>getComputedStyle(el).getPropertyValue("--surface").trim()),theme.surface);
      // Read actual browser-computed colors/geometry; calculate WCAG relative
      // luminance on the runner, avoiding TSX's Node-only function-name helper
      // in Playwright's serialized browser closure.
      const density=await preferences.getByRole("button",{pressed:true}).evaluate(el=>{
        const style=getComputedStyle(el);
        return {foreground:style.color,background:style.backgroundColor,height:el.getBoundingClientRect().height};
      });
      const luminosity=(value:string)=>{
        const values=value.match(/[-+]?(?:\d*\.\d+|\d+)(?:e[+-]?\d+)?/gi)?.map(Number);
        if(!values||values.length<3||values.length>4||(values.length===4&&values[3]!==1))return NaN;
        const srgb=value.startsWith("color(srgb ");
        if(!srgb&&!value.startsWith("rgb(")&&!value.startsWith("rgba("))return NaN;
        const channels=values.slice(0,3).map(x=>srgb?x:x/255);
        if(channels.some(x=>x<0||x>1))return NaN;
        return channels.map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((sum,v,i)=>sum+v*[.2126,.7152,.0722][i],0);
      };
      const foreground=luminosity(density.foreground),background=luminosity(density.background);
      const ratio=(Math.max(foreground,background)+.05)/(Math.min(foreground,background)+.05);
      assert(ratio>=4.5&&density.height>=44,JSON.stringify({width,density,ratio}));
      const modified=preferences.getByRole("switch",{name:"Geändert",exact:true});
      assert.equal(await modified.getAttribute("aria-checked"),"true");
      await modified.focus();
      await page.keyboard.press("Space");
      assert.equal(await modified.getAttribute("aria-checked"),"false");
      assert(await modified.evaluate(el=>el===document.activeElement),"Preference placement must not steal keyboard focus");
      const uploader=preferences.getByRole("switch",{name:"Hochgeladen von",exact:true});
      assert.equal(await uploader.getAttribute("aria-checked"),"false");
      await uploader.click();
      assert.equal(await uploader.getAttribute("aria-checked"),"true");
      await page.screenshot({path:".tmp/knowledge-discovery-auth/view-options-"+width+".png"});
      await recordVisual(page,"view-options-"+width);
      await page.keyboard.press("Escape");
      await preferences.waitFor({state:"hidden"});
      assert(await optionsTrigger.evaluate(el=>el===document.activeElement));
      await optionsTrigger.click();
      await preferences.waitFor();
      assert.equal(await modified.getAttribute("aria-checked"),"false");
      assert.equal(await uploader.getAttribute("aria-checked"),"true");
      await modified.press("Space");
      assert.equal(await modified.getAttribute("aria-checked"),"true");
      await uploader.press("Space");
      assert.equal(await uploader.getAttribute("aria-checked"),"false");
      await page.keyboard.press("Escape");
      await preferences.waitFor({state:"hidden"});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    }
    // One live folder tree: closed mobile navigation must not hydrate a hidden
    // duplicate. Opening, closing and crossing the desktop breakpoint preserve
    // the existing authorized drawer and never resurrect an abandoned drawer.
    const allFolderSearch=page.locator('input[type="search"][aria-label="Ordner suchen"]');
    await allFolderSearch.waitFor({state:"detached"});
    for(const width of [320,390]){
      await page.setViewportSize({width,height:900});
      const start=performance.now();
      await page.getByRole("button",{name:"Ordnernavigation öffnen",exact:true}).click();
      const narrowDrawer=page.getByRole("dialog",{name:"Ordner",exact:true});
      await narrowDrawer.waitFor();
      const drawerMs=performance.now()-start;
      assert(drawerMs<=1000,"Actual folder drawer acknowledgment exceeded 1s");
      console.log("Deferred folder drawer acknowledgment ms: "+Math.round(drawerMs));
      assert.equal(await allFolderSearch.count(),1,"Only the active narrow folder tree is mounted");
      await narrowDrawer.getByRole("button",{name:"Schließen",exact:true}).click();
      await allFolderSearch.waitFor({state:"detached"});
    }
    await page.getByRole("button",{name:"Ordnernavigation öffnen",exact:true}).click();
    await page.getByRole("dialog",{name:"Ordner",exact:true}).waitFor();
    await page.setViewportSize({width:1440,height:900});
    await page.getByRole("dialog",{name:"Ordner",exact:true}).waitFor({state:"detached"});
    await allFolderSearch.waitFor();
    assert.equal(await allFolderSearch.count(),1,"Only the desktop folder tree is mounted");
    await page.setViewportSize({width:390,height:900});
    await allFolderSearch.waitFor({state:"detached"});
    await page.getByRole("button",{name:"Ordnernavigation öffnen",exact:true}).click();
    const drawer=page.getByRole("dialog",{name:"Ordner",exact:true});
    await drawer.waitFor();
    assert.equal(await allFolderSearch.count(),1);
    await drawer.getByRole("searchbox",{name:"Ordner suchen",exact:true}).fill("ubersicht");
    await drawer.getByRole("link",{name:"Übersicht Archiv",exact:true}).waitFor();
    assert.equal(await drawer.getByText("Synthetic Hidden Folder",{exact:true}).count(),0);
    await page.screenshot({path:".tmp/knowledge-discovery-auth/folders-390.png"});
    await drawer.getByRole("button",{name:"Schließen",exact:true}).click();
    await drawer.waitFor({state:"hidden"});
    await page.getByRole("combobox",{name:"Dateityp",exact:true}).selectOption("image");
    await page.getByText("Keine passenden Dateien in diesem Ordner.").waitFor();
    await page.getByRole("button",{name:"Filter zurücksetzen"}).click();
    await page.context().grantPermissions(["clipboard-read","clipboard-write"],{origin:base});
    let copiedLinks:string[]=[];
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:900});
      await page.getByRole("button",{name:"Mehrfachauswahl",exact:true}).click();
      const bulk=page.getByTestId("workspace-bulk-selection");
      await bulk.getByRole("button",{name:"Alle Treffer auswählen",exact:true}).click();
      await bulk.getByText("2 Dateien ausgewählt",{exact:true}).waitFor();
      const rowToggle=page.getByRole("switch",{name:"Datei auswählen: Protokoll 10",exact:true});
      assert.equal(await rowToggle.getAttribute("aria-checked"),"true");
      const toggleBox=await rowToggle.boundingBox();
      assert(toggleBox&&toggleBox.height>=44&&toggleBox.width>=44);
      const row=page.getByRole("row").filter({has:rowToggle});
      const selectedBefore=await row.getAttribute("aria-selected");
      await rowToggle.focus();
      await page.keyboard.press("Space");
      assert.equal(await rowToggle.getAttribute("aria-checked"),"false");
      assert.equal(await row.getAttribute("aria-selected"),selectedBefore);
      assert(await rowToggle.evaluate(el=>el===document.activeElement));
      await page.keyboard.press("Enter");
      assert.equal(await rowToggle.getAttribute("aria-checked"),"true");
      assert.equal(await row.getAttribute("aria-selected"),selectedBefore);
      assert.equal(await page.getByRole("checkbox").count(),0);
      assert.equal(await page.getByRole("switch",{name:/Synthetic Hidden File/}).count(),0);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),"Bulk selection overflow "+width);
      const copyStarted=performance.now();
      await bulk.getByRole("button",{name:"Links kopieren",exact:true}).click();
      await bulk.getByText("2 Links kopiert",{exact:true}).waitFor();
      const copyMs=performance.now()-copyStarted;
      console.log("Internal multi-link copy acknowledgement "+width+"px ms: "+Math.round(copyMs));
      assert(copyMs<=1000,"Clipboard acknowledgement exceeded 1s");
      copiedLinks=(await page.evaluate(()=>navigator.clipboard.readText())).split("\n");
      assert.equal(copiedLinks.length,2);
      const ids=copiedLinks.map(link=>{const url=new URL(link);assert.equal(url.origin,base);assert.equal(url.pathname,path);assert.deepEqual([...url.searchParams.keys()],["document"]);return url.searchParams.get("document")}).sort();
      assert.deepEqual(ids,["knowledge-fixture-image","knowledge-fixture-pdf"]);
      await page.screenshot({path:".tmp/knowledge-discovery-auth/bulk-"+width+".png",fullPage:true});
      await recordVisual(page,"bulk-"+width);
      await files.fill("ubersicht");
      await bulk.getByText("0 Dateien ausgewählt",{exact:true}).waitFor();
      assert(await bulk.getByRole("button",{name:"Links kopieren",exact:true}).isDisabled());
      await files.fill("");
      await page.getByRole("button",{name:"Mehrfachauswahl",exact:true}).click();
    }

    await page.goto(base+path+"?hub=favorites&folder="+folderId);
    await page.getByTestId("workspace-hub-favorites-list").getByText("Protokoll 10",{exact:true}).waitFor();
    assert.equal(await page.getByText("Synthetic Hidden File",{exact:true}).count(),0);
    await page.screenshot({path:".tmp/knowledge-discovery-auth/favourites-390.png",fullPage:true});
    await page.goto(base+path+"?folder="+folderId);
    const unified=page.getByRole("searchbox",{name:"Dateien und Ordner suchen",exact:true});
    const globalForm=page.getByTestId("workspace-global-search-form");
    for(const width of [1440,390,320]){
      await page.setViewportSize({width,height:900});
      await globalForm.waitFor();
      const geometry=await globalForm.evaluate(form=>{
        const fields=Array.from(form.querySelectorAll("input,select,button")).map(el=>{
          const r=el.getBoundingClientRect();
          return {x:r.x,y:r.y,w:r.width,h:r.height,tag:el.tagName};
        });
        return {fields,rows:new Set(fields.map(f=>Math.round(f.y))).size,fit:form.scrollWidth<=form.clientWidth+1,
          pageFit:document.documentElement.scrollWidth<=innerWidth+1};
      });
      assert(geometry.fit&&geometry.pageFit,JSON.stringify({width,geometry}));
      assert(geometry.fields.length===4&&geometry.fields.every(f=>f.h>0&&f.w>=44),JSON.stringify({width,geometry}));
      // The input itself sits inside the 44px labelled search target; the
      // input may have smaller line height, but the other controls must be 44px.
      assert(geometry.fields.slice(1).every(f=>f.h>=44),JSON.stringify({width,geometry}));
      if(width<768){
        const [input,type,sort,submit]=geometry.fields;
        assert(input.y<type.y&&Math.abs(type.y-sort.y)<=1&&Math.abs(type.y-submit.y)<=1,JSON.stringify({width,geometry}));
      }
      await page.screenshot({path:".tmp/knowledge-discovery-auth/global-search-layout-"+width+".png",fullPage:true});
    }
    await page.setViewportSize({width:390,height:900});
    await unified.fill("ubersicht");
    await page.getByRole("button",{name:"Suchen",exact:true}).click();
    const results=page.getByTestId("workspace-global-results");
    await results.getByRole("link",{name:/Protokoll Archiv/}).waitFor();
    assert.equal(await results.getByRole("link").count(),3);
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:900});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
      await page.screenshot({path:".tmp/knowledge-discovery-auth/unified-"+width+".png",fullPage:true});
      await recordVisual(page,"unified-"+width);
    }
    await results.getByRole("link",{name:/Protokoll Archiv/}).click();
    await page.getByText("Übersicht Archiv",{exact:true}).first().waitFor();
    await page.getByRole("button",{name:"Detailbereich öffnen",exact:true}).click();
    await page.getByTestId("workspace-document-inspector").waitFor();
    await page.screenshot({path:".tmp/knowledge-discovery-auth/document-inspector-390.png"});
    await recordVisual(page,"document-inspector-390");
    await page.setViewportSize({width:1440,height:900});
    const desktopInspector=page.getByTestId("workspace-document-inspector").first();
    if(!(await desktopInspector.isVisible()))await page.getByRole("button",{name:"Detailbereich öffnen",exact:true}).click();
    await desktopInspector.waitFor({state:"visible"});
    await page.screenshot({path:".tmp/knowledge-discovery-auth/document-inspector-1440.png"});
    await recordVisual(page,"document-inspector-1440");
    await page.setViewportSize({width:390,height:900});
    await page.goto(base+path+"?q=Direct+access");
    await page.getByTestId("workspace-global-results").getByRole("link",{name:/Direct access document/}).click();
    await page.getByTestId("workspace-direct-document").getByText("Direct access document",{exact:true}).waitFor();
    assert.equal(await page.getByText("Synthetic Hidden Folder",{exact:true}).count(),0);
    const favourites=await page.request.get(base+"/api/workspace/favorites");
    assert(favourites.ok());assert.match(favourites.headers()["cache-control"]??"",/no-store/);
    assert(!JSON.stringify(await favourites.json()).includes("Synthetic Hidden"));
    const wrongScope=await page.request.get(base+"/api/workspace/favorites",{headers:{"x-sce-workspace-tenant":"wrong-tenant","x-sce-workspace-actor":reader}});
    assert.equal(wrongScope.status(),403);
    const other=await browser.newPage({viewport:{width:390,height:900},locale:"de-CH"});
    await other.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(other,denied);
    await other.goto(base+path+"?folder="+folderId);
    assert.equal(await other.getByText("Protokoll 10",{exact:true}).count(),0);
    assert.equal(await other.getByRole("searchbox",{name:"Dateien in diesem Ordner suchen",exact:true}).count(),0);
    await other.goto(base+path+"?q=ubersicht");
    await other.getByTestId("workspace-global-results").waitFor();
    assert.equal(await other.getByTestId("workspace-global-results").getByRole("link").count(),0);
    const otherFavourites=await other.request.get(base+"/api/workspace/favorites");
    assert(otherFavourites.ok());assert.deepEqual((await otherFavourites.json()).favorites,[]);
    for(const link of copiedLinks){
      await other.goto(link);
      assert.equal(await other.getByText("Protokoll 10",{exact:true}).count(),0);
      assert.equal(await other.getByText("Protokoll 2",{exact:true}).count(),0);
      assert.equal(await other.getByTestId("workspace-document-inspector").count(),0);
    }
    await db.workspaceAccessGrant.deleteMany({where:{tenantId,folderId,personId:reader+"-person"}});
    await page.goto(copiedLinks[0]);
    assert.equal(await page.getByText("Protokoll 10",{exact:true}).count(),0);
    assert.equal(await page.getByText("Protokoll 2",{exact:true}).count(),0);
    assert.equal(await page.getByTestId("workspace-document-inspector").count(),0);
    await verifyBatchMove(browser,other);
    console.log("Real signed-in workspace: authorized folder/file search, responsive screenshots, private favorites, multi-link copy with no grant and denial after revocation verified.");
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await db.$disconnect();await pool.end()});
