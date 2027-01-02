import assert from "node:assert/strict";
import {mkdirSync,writeFileSync} from "node:fs";
import {PrismaClient} from "@prisma/client";
import {PrismaPg} from "@prisma/adapter-pg";
import {Pool} from "pg";
import {chromium,type Page} from "playwright";
import {hashPassword} from "@/lib/auth/password";
import {assertSafeVerificationDatabase,assertVerificationMutationAuthorized} from "@/lib/test/safe-verification-database";
import {SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId,SCE_DS2_07G_VERIFICATION_PERSONA_EMAIL as email} from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";

const base="http://127.0.0.1:3000",out=".tmp/adaptive-navigation-auth";
const password=process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
assert(password&&process.env.APP_ENV==="local"&&process.env.CI==="true");
assertVerificationMutationAuthorized();
const url=assertSafeVerificationDatabase();
assert.equal(process.env.DATABASE_URL,url);assert.equal(process.env.DIRECT_URL,url);
const pool=new Pool({connectionString:url});
const db=new PrismaClient({adapter:new PrismaPg(pool)});
const readerId="adaptive-navigation-reader",readerEmail=readerId+"@example.test";
const platformId="adaptive-navigation-platform",platformEmail=platformId+"@example.test";
async function login(page:Page,loginEmail:string,expectedTenant:string|null=tenantId){
  const csrf=await page.request.get(base+"/api/auth/csrf");assert(csrf.ok());
  const result=await page.request.post(base+"/api/auth/callback/credentials",{form:{csrfToken:(await csrf.json()).csrfToken,email:loginEmail,password:password!,json:"true"}});
  assert(result.ok());
  const session=(await(await page.request.get(base+"/api/auth/session")).json()).user;
  assert.equal(session.email,loginEmail);assert.equal(session.activeTenantId,expectedTenant);
}
async function viewportEvidence(page:Page,name:string){
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Horizontal overflow: "+name);
  await page.screenshot({path:out+"/"+name+".png",fullPage:false});
  // Expose bounded rendered evidence of isolated synthetic fixtures when binary
  // artifact retrieval is unavailable; retain the original lossless PNGs.
  if(["desktop-shortcuts","phone-shortcuts-390","desktop-right","desktop-search","desktop-expanded-1440","desktop-context","desktop-collapsed-1440","tablet-1024","tablet-768","tablet-dashboard-768","tablet-dashboard-1024","mobile-390","mobile-more-390","mobile-personal-390","reader-390"].includes(name)){
    assert.equal(new URL(page.url()).origin,base);
    let jpeg=await page.screenshot({type:"jpeg",quality:50,fullPage:false});
    if(jpeg.length>140000)jpeg=await page.screenshot({type:"jpeg",quality:30,fullPage:false});
    assert(jpeg.length<=180000,"Synthetic visual evidence exceeds limit");
    const chunks=jpeg.toString("base64").match(/.{1,12000}/g)??[];
    for(const [index,chunk] of chunks.entries())console.log("SCE_NAV_VISUAL "+name+" "+(index+1)+"/"+chunks.length+" "+chunk);
  }
}
async function main(){
  // A low-privilege fixture uses the same tenant but no team, finance or role grants.
  const role=await db.role.create({data:{key:readerId,name:"Synthetic navigation reader",scope:"TENANT",tenantId}});
  const perm=await db.permission.findUniqueOrThrow({where:{key:"workspace.view"}});
  await db.rolePermission.create({data:{roleId:role.id,permissionId:perm.id}});
  await db.user.create({data:{id:readerId,tenantId,email:readerEmail,firstName:"Navigation",lastName:"Reader",passwordHash:await hashPassword(password!)}});
  await db.tenantMembership.create({data:{tenantId,userId:readerId,isActive:true}});
  await db.userRole.create({data:{tenantId,userId:readerId,roleId:role.id}});
  await db.person.create({data:{id:readerId+"-person",tenantId,userId:readerId,firstName:"Navigation",lastName:"Reader"}});
  // The platform-only persona is created solely in this disposable, guarded
  // database. No tenant membership and no changes to the canonical role/grants.
  const platformRole=await db.role.findUniqueOrThrow({where:{key:"super_admin"}});
  assert.equal(platformRole.scope,"PLATFORM");assert.equal(platformRole.tenantId,null);
  await db.user.create({data:{id:platformId,email:platformEmail,firstName:"Synthetic",lastName:"Platform",passwordHash:await hashPassword(password!)}});
  await db.userRole.create({data:{userId:platformId,roleId:platformRole.id}});
  const seasons=await db.season.findMany({where:{isActive:true},select:{id:true}});
  assert(seasons.length>0,"Expected active synthetic verification season");
  for(const suffix of ["A","B","C"]){
    const teamId="nav-fixture-team-"+suffix,title="Synthetic Navigation Team "+suffix;
    await db.team.create({data:{id:teamId,tenantId,slug:teamId,name:title,category:"JUNIOREN",isActive:true}});
    for(const season of seasons)await db.teamSeason.create({data:{id:teamId+"-"+season.id,teamId,seasonId:season.id,displayName:title,status:"ACTIVE"}});
  }
  mkdirSync(out,{recursive:true});
  const browser=await chromium.launch({headless:true});
  const timings:{name:string;elapsedMs:number}[]=[];
  const taskNavigation:{width:number;samples:number[];p75:number;worst:number}[]=[];
  const repeats:{name:string;sample:number;elapsedMs:number}[]=[];
  const repeatSummaries:{name:string;samples:number;median:number;p75:number;worst:number;budget:number;labScore:number}[]=[];
  const diagnosticProfiles:{width:number;action:string;sample:number;elapsedMs:number;metrics:Record<string,number>}[]=[];
  function record(name:string,sample:number,start:number){repeats.push({name,sample,elapsedMs:performance.now()-start});}
  function summary(name:string,budget:number){
    const values=repeats.filter(row=>row.name===name).map(row=>row.elapsedMs).sort((a,b)=>a-b);
    assert.equal(values.length,30,"Exactly thirty warm interaction samples: "+name);
    const quantile=(p:number)=>values[Math.ceil(values.length*p)-1];
    const p75=quantile(.75),ratio=p75/budget;
    const labScore=ratio<=.8?10:ratio<=.9?9.5:ratio<=1?9:ratio<=1.1?8:7;
    repeatSummaries.push({name,samples:values.length,median:quantile(.5),p75,worst:values.at(-1)!,budget,labScore});
  }
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900},locale:"de-CH",timezoneId:"Europe/Zurich"});
    page.setDefaultTimeout(30000);
    const trace:{event:string;detail:string}[]=[];
    page.on("framenavigated",frame=>{if(frame===page.mainFrame())trace.push({event:"navigation",detail:new URL(frame.url()).pathname})});
    page.on("pageerror",error=>trace.push({event:"pageerror",detail:error.message.slice(0,200)}));
    await page.route("**/*",r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
    try{
      await login(page,email);await page.goto(base+"/dashboard");
      const side=page.getByRole("complementary",{name:"Navigation"}),club=side.getByRole("button",{name:"Verein",exact:true});
      await club.waitFor();const main=page.locator(".sce-app-main-with-mobile-nav");
      assert.equal(await main.count(),1,"Exactly one authenticated content region");
      async function geometry(inset:number){
        await page.waitForFunction(expected=>{
          const menu=document.querySelector(".sce-adaptive-sidebar"),content=document.querySelector(".sce-app-main-with-mobile-nav");
          return !!menu&&!!content&&Math.round(menu.getBoundingClientRect().width)===expected&&Math.round(content.getBoundingClientRect().x)===expected;
        },inset);
        assert(await side.isVisible());
      }
      async function assertDashboardGreeting(viewport:"desktop"|"tablet"|"phone"){
        const greeting=main.getByTestId("personal-dashboard-greeting");
        await greeting.waitFor();
        const heading=greeting.getByRole("heading",{level:1});
        assert(await heading.isVisible());
        if(viewport==="phone"){
          const metrics=await heading.evaluate(el=>{
            const style=getComputedStyle(el),box=el.getBoundingClientRect();
            return {height:box.height,lineHeight:parseFloat(style.lineHeight),whiteSpace:style.whiteSpace,
              textOverflow:style.textOverflow,fullText:el.textContent?.trim(),title:el.getAttribute("title"),
              fits:document.documentElement.scrollWidth<=innerWidth+1};
          });
          assert(metrics.fullText&&metrics.title===metrics.fullText,"Mobile greeting retains the full accessible name");
          assert(metrics.whiteSpace==="nowrap"&&metrics.textOverflow==="ellipsis"&&metrics.height<=metrics.lineHeight+1&&metrics.fits,
            "Mobile greeting must reserve one stable line through font swap and fit the viewport: "+JSON.stringify(metrics));
        }
        assert(await greeting.getByTestId("personal-dashboard-date").isVisible());
        assert.equal(await greeting.getByTestId("personal-dashboard-tenant").isVisible(),viewport!=="phone");
        assert.equal(await greeting.getByTestId("personal-dashboard-intro").isVisible(),viewport==="desktop");
        assert.equal(await greeting.locator('a[aria-label="Mein Konto"]').isVisible(),viewport==="desktop");
        assert.equal(await main.locator('nav[aria-label="Brotkrumen"]').isVisible(),viewport!=="phone");
        assert(await page.getByTestId("sce-global-navigation").getByRole("button",{name:"Konto-Menü",exact:true}).isVisible());
        assert(await page.getByTestId("sce-tenant-home-link").isVisible());
      }
      async function assertDashboardColumns(expected:1|2){
        const workspace=main.getByTestId("personal-dashboard-workspace");
        await workspace.waitFor();
        const layout=await workspace.evaluate(el=>({columns:getComputedStyle(el).gridTemplateColumns.split(/\s+/).filter(Boolean).length,width:el.getBoundingClientRect().width}));
        assert.equal(layout.columns,expected,`Dashboard columns must reflect available workspace width (${layout.width}px)`);
      }
      await geometry(252);await assertDashboardGreeting("desktop");await assertDashboardColumns(2);await viewportEvidence(page,"desktop-expanded");
      for(const width of [1280,1920,3440,5120,1440]){
        await page.setViewportSize({width,height:900});
        await geometry(252);await viewportEvidence(page,"desktop-expanded-"+width);
      }
      if(await club.getAttribute("aria-expanded")!=="true")await club.click();
      const people=side.getByRole("link",{name:"Personen & Teams",exact:true});
      await people.waitFor();const href=await people.getAttribute("href");assert(href&&href.startsWith("/dashboard/"));
      await people.hover();await page.locator("#sce-workspace-main").click({position:{x:5,y:5}});assert.equal(await club.getAttribute("aria-expanded"),"true");
      const started=performance.now();await people.click();await page.waitForURL(u=>u.pathname===new URL(href,base).pathname);
      await main.getByRole("heading",{name:"Teams",exact:true}).waitFor();
      await main.getByText("Synthetic Navigation Team A",{exact:true}).first().waitFor();
      timings.push({name:"desktop people useful Teams content",elapsedMs:performance.now()-started});
      assert.equal(await club.getAttribute("aria-expanded"),"true");
      assert(["page","location"].includes((await people.getAttribute("aria-current"))??"")||await people.locator("..").getAttribute("data-active")==="true");
      await viewportEvidence(page,"desktop-context");
      // The desktop tree may leave the phone DOM, but its disclosures and the
      // same rail remain available immediately after resizing back.
      await page.setViewportSize({width:390,height:844});
      await page.locator(".sce-adaptive-sidebar .sce-adaptive-tree").waitFor({state:"detached"});
      await page.getByRole("navigation",{name:"Mobile Hauptnavigation"}).waitFor();
      await page.setViewportSize({width:1440,height:900});
      await geometry(252);await club.waitFor();
      assert.equal(await club.getAttribute("aria-expanded"),"true");await people.waitFor();
      const grip=page.getByRole("separator",{name:"Navigationsbreite"});
      const rect=await grip.boundingBox();
      assert(rect);
      await page.mouse.move(rect.x+5,rect.y+100);
      await page.mouse.down();await page.mouse.move(rect.x+69,rect.y+100);await page.mouse.up();
      await geometry(316);
      await side.getByRole("button",{name:"Navigation nach rechts verschieben"}).click();
      await grip.press("ArrowLeft");
      // The app reserves a stable scrollbar gutter. Measure against the rendered shell.
      await page.waitForFunction(()=>document.querySelector(".sce-adaptive-sidebar")?.getBoundingClientRect().width===324);
      const rail=await side.boundingBox(),shell=await page.locator(".sce-adaptive-header").boundingBox(),content=await main.boundingBox();
      assert(rail&&shell&&content);
      await viewportEvidence(page,"desktop-right");
      assert(Math.abs(rail.x+rail.width-shell.x-shell.width)<=1,"Right rail must align with the header");
      assert(content.x<=1&&content.x+content.width<=rail.x+1,"Right rail must not overlap the workspace");
      await side.getByRole("button",{name:"Navigation nach links verschieben"}).click();
      await grip.dblclick();await geometry(252);
      const collapseStarted=performance.now();
      await side.getByRole("button",{name:"Navigation einklappen"}).click();await geometry(72);
      timings.push({name:"desktop collapse stable geometry",elapsedMs:performance.now()-collapseStarted});
      await viewportEvidence(page,"desktop-collapsed");
      // The new intent-loaded search must be independently usable from the collapsed rail.
      const searchTrigger=page.getByRole("button",{name:"Verein durchsuchen",exact:true});
      const searchDialog=page.getByRole("dialog",{name:"Verein durchsuchen",exact:true});
      const searchInput=searchDialog.getByRole("combobox",{name:"Verein durchsuchen",exact:true});
      const field=page.getByRole("combobox",{name:"Verein durchsuchen",exact:true});
      const searchStart=performance.now();
      await field.click();
      await page.keyboard.type("Teams");
      await page.getByRole("listbox",{name:"Suchergebnisse"}).waitFor();
      await page.getByRole("listbox",{name:"Suchergebnisse"}).getByRole("option").first().waitFor();
      timings.push({name:"inline Teams first result including typing",elapsedMs:performance.now()-searchStart});
      await viewportEvidence(page,"desktop-search");
      assert.equal(await field.inputValue(),"Teams");
      const mountedList=await page.getByRole("listbox",{name:"Suchergebnisse"}).elementHandle();
      assert(mountedList);
      await field.fill("Team");
      await page.getByRole("listbox",{name:"Suchergebnisse"}).getByRole("option").first().waitFor();
      assert(await mountedList.evaluate(el=>el.isConnected&&el===document.getElementById(el.id)),"Inline typeahead must keep the same result list mounted");
      await field.fill("Teams");
      assert(await mountedList.evaluate(el=>el.isConnected&&el===document.getElementById(el.id)));
      await mountedList.dispose();
      assert(await field.evaluate(el=>el===document.activeElement));
      assert(!await searchDialog.isVisible());
      await page.keyboard.press("Escape");
      assert(await field.evaluate(el=>el===document.activeElement));
      async function exerciseDelayedSearch(input: typeof field, mode: "success" | "failure") {
        let release!:()=>void;
        const delayed=new Promise<void>(done=>{release=done;});
        await page.route("**/api/sce/search",async route=>{
          await delayed;
          await new Promise(resolve=>setTimeout(resolve,600));
          if(mode==="failure") return route.fulfill({status:503,json:{results:[]}});
          await route.fulfill({json:{results:Array.from({length:8},(_,i)=>({
            kind:"teams",title:"Delayed team "+i,href:"/dashboard/teams/synthetic-"+i,reference:null,status:null,
          }))}});
        });
        // A standalone "Team" is a scope token and has no query text for remote search.
        await input.fill("Tea");
        const options=page.getByRole("listbox",{name:"Suchergebnisse"});
        await options.getByRole("option").first().waitFor();
        const selected=options.locator('[aria-selected="true"]');
        const started=performance.now();
        try {
          const optionCount = await options.getByRole("option").count();
          for(let step=0;step<optionCount;step++){
            await input.press("ArrowDown");
            if((await selected.locator("strong").innerText())==="Teams") break;
          }
          assert.equal(await selected.locator("strong").innerText(),"Teams");
          const activeId=await selected.getAttribute("id");
          release();
          if(mode==="success") await options.getByText("Delayed team 0",{exact:true}).waitFor();
          else await page.getByText("Eintragssuche vorübergehend nicht verfügbar.",{exact:true}).waitFor();
          assert.equal(await selected.getAttribute("id"),activeId);
          assert.equal(await input.getAttribute("aria-activedescendant"),activeId);
          assert.equal(await selected.locator("strong").innerText(),"Teams");
          assert(await input.evaluate(el=>el===document.activeElement));
          timings.push({name:"delayed "+mode+" stable choice "+page.viewportSize()?.width,elapsedMs:performance.now()-started});
          await input.press("Enter");
          await options.waitFor({state:"hidden"});
          await page.waitForURL(url=>url.pathname===new URL(href!,base).pathname);
          await main.getByText("Synthetic Navigation Team A",{exact:true}).first().waitFor();
        } finally {
          release();
          await page.unroute("**/api/sce/search");
        }
      }
      await exerciseDelayedSearch(field,"success");
      await field.blur();await page.keyboard.press("Control+k");
      await page.waitForFunction(()=>document.activeElement?.getAttribute("role")==="combobox");
      const shortcuts=page.getByRole("group",{name:"Häufige Suchanfragen"});
      await shortcuts.waitFor();
      assert(await shortcuts.evaluate(el=>el.scrollWidth<=el.clientWidth+1),"No horizontal shortcut scrolling");
      await viewportEvidence(page,"desktop-shortcuts");
      await page.getByRole("listbox",{name:"Suchergebnisse"}).waitFor();
      await page.keyboard.press("Escape");
      await page.getByRole("listbox",{name:"Suchergebnisse"}).waitFor({state:"hidden"});
      assert(await field.evaluate(el=>el===document.activeElement));
      await geometry(72);

      for(const width of [1920,3440,5120,1440,1280]){
        await page.setViewportSize({width,height:900});await geometry(72);
        const brand=await page.getByTestId("sce-tenant-home-link").boundingBox();
        const opener=await page.getByTestId("sce-adaptive-header-expand").boundingBox();
        assert(brand&&opener&&opener.x>=brand.x+brand.width-1&&opener.x-brand.x-brand.width<=28,"Collapsed opener must stay adjacent to the club identity");
        await viewportEvidence(page,"desktop-collapsed-"+width);
      }
      for(const width of [1024,768]){
        await page.setViewportSize({width,height:900});await geometry(72);await viewportEvidence(page,"tablet-"+width);
      }
      const headerExpand=page.getByTestId("sce-adaptive-header-expand");
      await headerExpand.waitFor();assert.equal(await headerExpand.innerText(),"Navigation ausklappen");
      await headerExpand.focus();await page.keyboard.press("Enter");await geometry(252);
      await headerExpand.waitFor({state:"detached"});
      await page.waitForFunction(()=>document.activeElement?.getAttribute("aria-label")==="Navigation einklappen");
      // Measure actual warm controls separately from document-load, field INP and real-user timings.
      for(const width of [1440,3440]){
        await page.setViewportSize({width,height:900});await geometry(252);
        for(let sample=1;sample<=30;sample++){
          let started=performance.now();await side.getByRole("button",{name:"Navigation einklappen"}).click();await geometry(72);
          record("desktop "+width+" collapse",sample,started);
          started=performance.now();await headerExpand.click();await geometry(252);
          record("desktop "+width+" expand",sample,started);
          started=performance.now();await field.click();await page.getByRole("listbox",{name:"Suchergebnisse"}).waitFor();
          await page.waitForFunction(()=>document.activeElement?.getAttribute("role")==="combobox");
          record("desktop "+width+" search open",sample,started);
          started=performance.now();await page.keyboard.press("Escape");await page.getByRole("listbox",{name:"Suchergebnisse"}).waitFor({state:"hidden"});
          assert(await field.evaluate(el=>el===document.activeElement));
          record("desktop "+width+" search close",sample,started);
        }
        for(const action of ["collapse","expand","search open","search close"])summary("desktop "+width+" "+action,100);
      }
      const mobileCdp=await page.context().newCDPSession(page);
      for(const width of [390,320,360,430]){
        await page.setViewportSize({width,height:844});
        const constrained=width===390||width===320;
        await mobileCdp.send("Emulation.setCPUThrottlingRate",{rate:constrained?4:1});
        await mobileCdp.send("Network.emulateNetworkConditions",{offline:false,latency:constrained?150:0,downloadThroughput:constrained?1600000/8:-1,uploadThroughput:constrained?750000/8:-1});
        const mobile=page.getByRole("navigation",{name:"Mobile Hauptnavigation"});
        const more=mobile.getByRole("button",{name:"Mehr"});await more.waitFor();
        assert.equal(await side.isVisible(),false);
        await page.locator(".sce-adaptive-sidebar .sce-adaptive-tree").waitFor({state:"detached"});
        assert.deepEqual(await mobile.getByRole("link").allTextContents(),["Übersicht","Planung","Aufgaben"]);
        await mobile.getByRole("link",{name:"Übersicht"}).click();
        await page.waitForURL(u=>u.pathname==="/dashboard");
        await main.getByText("Mein Tag",{exact:true}).first().waitFor();
        await assertDashboardGreeting("phone");await assertDashboardColumns(1);
        assert.equal(await headerExpand.isVisible(),false);
        await viewportEvidence(page,"mobile-"+width);
        if(width===390){
          // Dashboard customizer is loaded on first intent; preserve the keyboard
          // sheet lifecycle and return focus to the same visible trigger.
          const customize=main.getByTestId("personal-quick-access-customize");
          await customize.waitFor();assert.equal(await customize.getAttribute("aria-expanded"),"false");
          const opened=performance.now();await customize.focus();await customize.press("Enter");
          const sheet=page.getByRole("dialog",{name:"Schnellzugriff anpassen",exact:true});
          await sheet.waitFor();await sheet.getByRole("heading",{name:/Angeheftet/}).waitFor();
          timings.push({name:"mobile 390 first quick-access customization useful",elapsedMs:performance.now()-opened});
          assert.equal(await sheet.getByRole("checkbox").count(),0);
          await viewportEvidence(page,"mobile-quick-access-390");
          await page.keyboard.press("Escape");await sheet.waitFor({state:"hidden"});
          await page.waitForFunction(()=>document.activeElement?.getAttribute("data-testid")==="personal-quick-access-customize");
          await customize.press("Enter");await sheet.waitFor();
          await sheet.getByRole("button",{name:"Abbrechen",exact:true}).click();await sheet.waitFor({state:"hidden"});
          await page.waitForFunction(()=>document.activeElement?.getAttribute("data-testid")==="personal-quick-access-customize");
          await page.evaluate(()=>window.scrollTo(0,0));
        }
        const moreStarted=performance.now();
        await more.click();const drawer=page.getByRole("region",{name:"Navigation"});await drawer.waitFor();
        timings.push({name:"mobile "+width+" More visible",elapsedMs:performance.now()-moreStarted});
        assert.equal(await main.isVisible(),false);
        assert.equal(await page.locator("html").getAttribute("data-sce-adaptive-more-open"),"true");
        assert.equal(await page.locator("html").evaluate(el=>getComputedStyle(el).overflowY),"hidden");
        for(const row of await drawer.locator(".sce-adaptive-groups>li>.sce-adaptive-row").all()){
          const box=await row.boundingBox();assert(box&&box.height>=56,"Mobile domain row target height");
        }
        await viewportEvidence(page,"mobile-more-"+width);
        // Opening global search from More dismisses the mobile navigation and
        // restores the actual workspace after the search dialog is closed.
        await searchTrigger.click();
        await searchInput.waitFor();
        await shortcuts.waitFor();
        assert(await shortcuts.evaluate(el=>el.scrollWidth<=el.clientWidth+1),"No horizontal shortcut scrolling on phones");
        if(width===390)await viewportEvidence(page,"phone-shortcuts-390");
        assert(await searchDialog.evaluate(el=>el.matches(":modal")&&getComputedStyle(el).visibility==="visible"&&getComputedStyle(el).contentVisibility==="visible"));
        await drawer.waitFor({state:"detached"});
        const cachedDrawer=page.locator(".sce-adaptive-mobile-more");
        assert.equal(await cachedDrawer.count(),1);
        assert.equal(await cachedDrawer.isVisible(),false);
        assert.notEqual(await cachedDrawer.getAttribute("inert"),null);
        assert.equal(await cachedDrawer.getAttribute("aria-hidden"),"true");
        const retained=await cachedDrawer.evaluate(el=>{const style=getComputedStyle(el);return {width:el.getBoundingClientRect().width,visibility:style.visibility,pointerEvents:style.pointerEvents}});
        assert(retained.width>0&&retained.visibility==="hidden"&&retained.pointerEvents==="none","Closed More retains layout but never hit testing");
        await page.keyboard.press("Escape");
        await searchDialog.waitFor({state:"hidden"});
        assert(await searchTrigger.evaluate(el=>el===document.activeElement));
        // The fixed-size phone dialog may retain layout, but never the closed
        // modal's visibility, pointer target, accessibility or keyboard focus.
        const rawSearch=page.locator('dialog[aria-label="Verein durchsuchen"]');
        assert.equal(await searchDialog.count(),0);
        const closed=await rawSearch.evaluate(el=>{
          const modal=el as HTMLDialogElement,previous=document.activeElement;
          modal.querySelector("input")?.focus({preventScroll:true});
          const style=getComputedStyle(modal);
          return {open:modal.open,visibility:style.visibility,pointerEvents:style.pointerEvents,contentVisibility:style.contentVisibility,width:modal.getBoundingClientRect().width,focusUnchanged:previous===document.activeElement};
        });
        assert.equal(closed.open,false);assert.equal(closed.visibility,"hidden");assert.equal(closed.pointerEvents,"none");assert.equal(closed.contentVisibility,"hidden");
        assert(closed.width>0&&closed.focusUnchanged,"Closed phone search retains layout only, never focus");
        assert(await main.isVisible(),"Search dismissal must restore the workspace, not reopen More");
        assert.equal(await page.locator("html").getAttribute("data-sce-adaptive-more-open"),null);
        assert.notEqual(await page.locator("html").evaluate(el=>getComputedStyle(el).overflowY),"hidden");
        await more.click();await drawer.waitFor();
        await drawer.getByRole("button",{name:"Navigation schliessen"}).waitFor();
        const closeStarted=performance.now();await page.keyboard.press("Escape");
        await drawer.waitFor({state:"detached"});assert(await more.evaluate(el=>document.activeElement===el));
        timings.push({name:"mobile "+width+" More dismissed and focus restored",elapsedMs:performance.now()-closeStarted});
        if(constrained){
          for(let sample=1;sample<=30;sample++){
            let started=performance.now();await more.click();await drawer.waitFor();
            record("mobile "+width+" More open",sample,started);
            started=performance.now();await page.keyboard.press("Escape");await drawer.waitFor({state:"detached"});
            assert(await more.evaluate(el=>document.activeElement===el));
            record("mobile "+width+" More close",sample,started);
            started=performance.now();await searchTrigger.click();await searchInput.waitFor();
            await page.waitForFunction(()=>document.activeElement?.getAttribute("role")==="combobox");
            record("mobile "+width+" search open",sample,started);
            started=performance.now();await page.keyboard.press("Escape");await searchDialog.waitFor({state:"hidden"});
            assert(await searchTrigger.evaluate(el=>el===document.activeElement));
            record("mobile "+width+" search close",sample,started);
          }
          for(const action of ["More open","More close","search open","search close"])summary("mobile "+width+" "+action,100);
          // Separate diagnostic samples after the mandatory timed loops: CDP
          // style/layout/script costs guide a real fix, not a changed budget.
          await mobileCdp.send("Performance.enable");
          const metricNames=["ScriptDuration","LayoutDuration","RecalcStyleDuration","TaskDuration","LayoutCount","RecalcStyleCount"];
          const snapshot=async()=>Object.fromEntries((await mobileCdp.send("Performance.getMetrics")).metrics.map(metric=>[metric.name,metric.value]));
          const profile=async(action:string,sample:number,run:()=>Promise<void>)=>{
            const before=await snapshot(),start=performance.now();
            await run();
            const elapsedMs=performance.now()-start,after=await snapshot();
            const metrics:Record<string,number>={};
            for(const name of metricNames){
              assert(Number.isFinite(before[name])&&Number.isFinite(after[name]),"Missing CDP metric "+name);
              metrics[name]=after[name]-before[name];
            }
            diagnosticProfiles.push({width,action,sample,elapsedMs,metrics});
          };
          for(let sample=1;sample<=3;sample++){
            await profile("More open",sample,async()=>{await more.click();await drawer.waitFor()});
            await page.keyboard.press("Escape");await drawer.waitFor({state:"detached"});
            assert(await more.evaluate(el=>document.activeElement===el));
            await profile("search open",sample,async()=>{await searchTrigger.click();await searchInput.waitFor();await page.waitForFunction(()=>document.activeElement?.getAttribute("role")==="combobox")});
            await page.keyboard.press("Escape");await searchDialog.waitFor({state:"hidden"});
            assert(await searchTrigger.evaluate(el=>document.activeElement===el));
          }
          await mobileCdp.send("Performance.disable");
        }
        // Separate reduced-height check models the virtual-keyboard viewport:
        // one scroll owner, no horizontal clipping, and a stable input while
        // navigating initially overflowing shortcuts/results.
        await page.setViewportSize({width,height:340});
        await searchTrigger.click();await searchInput.waitFor();
        const scrollBody=searchDialog.getByTestId("navigation-search-scroll");
        const firstField=await searchInput.boundingBox();assert(firstField);
        assert(await scrollBody.evaluate(el=>el.scrollHeight>el.clientHeight&&el.scrollWidth<=el.clientWidth+1),"Phone search body must scroll vertically without horizontal clipping");
        await scrollBody.evaluate(el=>el.scrollTop=el.scrollHeight);
        const scrolledField=await searchInput.boundingBox();assert(scrolledField&&Math.abs(scrolledField.y-firstField.y)<1,"Search input must stay visible when the body scrolls");
        await searchInput.fill("Teams");
        assert(await scrollBody.evaluate(el=>el.scrollTop<1),"New query resets the phone scroll owner");
        await searchInput.press("ArrowDown");
        assert(await searchInput.evaluate(el=>!!el.getAttribute("aria-activedescendant")&&document.activeElement===el),"Keyboard selection stays in the fixed search field");
        await page.keyboard.press("Escape");await searchDialog.waitFor({state:"hidden"});
        assert(await searchTrigger.evaluate(el=>document.activeElement===el));
        await page.setViewportSize({width,height:900});
        await searchTrigger.click(); await searchInput.waitFor();
        await exerciseDelayedSearch(searchInput,width===390?"success":"failure");
        const personal=mobile.getByRole("link",{name:"Aufgaben",exact:true});
        const personalStarted=performance.now();
        await personal.click();await page.waitForURL(u=>u.pathname==="/dashboard/aufgaben"&&u.searchParams.get("bereich")==="meine");
        await main.getByTestId("personal-actions-inbox").waitFor({state:"visible"});
        if(width===390)timings.push({name:"mobile 390 Tasks useful content",elapsedMs:performance.now()-personalStarted});
        assert.equal(await personal.getAttribute("aria-current"),"page");
        await viewportEvidence(page,"mobile-personal-"+width);
        // Repeat actual shortcut navigation to loaded task content separately
        // from the 30 interaction-feedback samples and initial route visit.
        if(constrained){
          const values:number[]=[];
          for(let sample=1;sample<=5;sample++){
            await mobile.getByRole("link",{name:"Übersicht",exact:true}).click();
            await page.waitForURL(u=>u.pathname==="/dashboard");
            await main.getByText("Mein Tag",{exact:true}).first().waitFor();
            const started=performance.now();
            await personal.click();
            await page.waitForURL(u=>u.pathname==="/dashboard/aufgaben"&&u.searchParams.get("bereich")==="meine");
            await main.getByTestId("personal-actions-inbox").waitFor({state:"visible"});
            assert.equal(await personal.getAttribute("aria-current"),"page");
            values.push(performance.now()-started);
          }
          const sorted=[...values].sort((a,b)=>a-b);
          taskNavigation.push({width,samples:values,p75:sorted[Math.ceil(values.length*.75)-1],worst:sorted.at(-1)!});
        }
      }
      await mobileCdp.detach();
      // Tablet dashboard visual acceptance is separate from all timed interaction samples.
      for(const [width,columns] of [[1024,2],[768,1]] as const){
        await page.setViewportSize({width,height:900});await page.goto(base+"/dashboard");
        await main.getByText("Mein Tag",{exact:true}).first().waitFor();
        // A fresh tablet navigation starts in auto mode. CSS projects the
        // compact rail before hydration; its SSR label may briefly be the
        // desktop Collapse label. Wait for the real hydrated compact state,
        // not a transient isVisible() result that can disappear before click.
        await geometry(72);
        const expand=side.getByRole("button",{name:"Navigation ausklappen",exact:true});
        await expand.waitFor({state:"visible"});
        assert.equal(await expand.getAttribute("aria-expanded"),"false");
        assert.equal(await side.getByRole("button",{name:"Navigation einklappen",exact:true}).count(),0);
        await assertDashboardGreeting("tablet");await assertDashboardColumns(columns);
        await viewportEvidence(page,"tablet-dashboard-"+width);
      }
      assert.deepEqual(trace.filter(item=>item.event==="pageerror"),[],"Browser exceptions during navigation");
    }catch(error){
      const state=await page.evaluate(()=>{
        const button=document.querySelector('[data-sce-mobile-bottom-nav] button');
        const box=button?.getBoundingClientRect();
        return {path:location.pathname,search:location.search,active:document.activeElement?.getAttribute("aria-label"),mobileNav:document.querySelectorAll('[data-sce-mobile-bottom-nav]').length,button:box&&{x:box.x,y:box.y,w:box.width,h:box.height},dialog:document.querySelectorAll('dialog[open]').length,viewport:{width:innerWidth,height:innerHeight},visibility:document.visibilityState};
      }).catch(()=>null);
      console.error("Adaptive navigation failure state",JSON.stringify({trace:trace.slice(-40),state}));
      await page.screenshot({path:out+"/admin-failure.png"}).catch(()=>{});throw error
    }
    finally{await page.close()}
    for(const width of [1440,390]){
      const page=await browser.newPage({viewport:{width,height:900},locale:"de-CH",timezoneId:"Europe/Zurich"});
      page.setDefaultTimeout(30000);await page.route("**/*",r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
      try{
        await login(page,readerEmail);await page.goto(base+"/dashboard/workspace");
        if(width<768)await page.getByRole("button",{name:"Mehr",exact:true}).click();
        const nav=width<768?page.getByRole("region",{name:"Navigation"}):page.getByRole("complementary",{name:"Navigation"});
        await nav.waitFor();
        assert.equal(await nav.getByRole("button",{name:"Administration",exact:true}).count(),0);
        // Inspect every available disclosure; no prohibited route may be rendered.
        for(const button of await nav.locator('button[aria-controls][aria-expanded="false"]').all())if(await button.isVisible())await button.click();
        for(const button of await nav.locator('button[aria-controls][aria-expanded="false"]').all())if(await button.isVisible())await button.click();
        const links=await nav.getByRole("link").evaluateAll(items=>items.map(item=>item.getAttribute("href")??""));
        assert(!links.some(href=>/^\/(dashboard\/(finance|administration|teams)|vereinsleitung)/.test(href)),"Restricted route shown");
        await viewportEvidence(page,"reader-"+width);
      }catch(error){await page.screenshot({path:out+"/reader-"+width+"-failure.png"}).catch(()=>{});throw error}
      finally{await page.close()}
    }
    // Exercise the separate platform dynamic boundary with a real no-tenant
    // authenticated account, away from the existing measured club samples.
    for(const width of [1440,390]){
      const page=await browser.newPage({viewport:{width,height:900},locale:"de-CH",timezoneId:"Europe/Zurich"});
      page.setDefaultTimeout(30000);
      await page.route("**/*",r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
      const errors:string[]=[];page.on("pageerror",error=>errors.push(error.message));
      try{
        await login(page,platformEmail,null);
        const response=await page.goto(base+"/dashboard/platform",{waitUntil:"domcontentloaded"});assert(response?.ok());
        assert.equal(new URL(page.url()).pathname,"/dashboard/platform");
        await page.getByRole("heading",{name:"SportClubEvo Platform",exact:true}).waitFor();
        await page.getByTestId("sce-global-navigation").waitFor();
        assert.equal(await page.locator("[data-sce-adaptive-club]").count(),0);
        if(width<768){
          await page.getByTestId("global-nav-mobile-menu").click();
          await page.getByTestId("global-nav-drawer").waitFor();
          await page.keyboard.press("Escape");
          await page.getByTestId("global-nav-drawer").waitFor({state:"hidden"});
        }
        await viewportEvidence(page,"platform-"+width);
        assert.deepEqual(errors,[],"Platform navigation must hydrate without browser errors");
      }finally{await page.close()}
    }
    writeFileSync(out+"/timings.json",JSON.stringify({timings,repeats,repeatSummaries,taskNavigation,diagnosticProfiles,note:"Warm scripted click-to-visible/focus latency, desktop unthrottled, 390/320 4x CPU 150ms Fast 4G; not field INP, comparative baseline or real-user task-time proof."},null,2)+"\n");
    console.log("SCE_NAV_TIMINGS",JSON.stringify(timings));
    console.log("SCE_NAV_REPEAT_LAB",JSON.stringify(repeatSummaries));
    console.log("SCE_NAV_TASK_USEFUL_REPEAT",JSON.stringify(taskNavigation));
    console.log("SCE_NAV_DIAGNOSTIC_PROFILES",JSON.stringify(diagnosticProfiles));
    assert.deepEqual(taskNavigation.map(row=>row.width),[390,320]);
    assert(taskNavigation.every(row=>row.samples.length===5&&row.samples.every(Number.isFinite)&&row.p75<=1000),"Repeated mobile task useful-content p75 must meet 1000ms");
    assert.equal(repeatSummaries.length,16,"All desktop and constrained mobile interaction sets required");
    assert.deepEqual(repeatSummaries.filter(metric=>metric.p75>metric.budget).map(metric=>metric.name),[],"Hard feedback budgets must pass; 9.5 score below 90% remains a separate gate.");
  }finally{await browser.close()}
}
main().catch(error=>{console.error(error);process.exitCode=1}).finally(async()=>{await db.$disconnect();await pool.end()});
