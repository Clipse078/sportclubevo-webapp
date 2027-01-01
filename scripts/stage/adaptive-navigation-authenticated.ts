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
async function login(page:Page,loginEmail:string){
  const csrf=await page.request.get(base+"/api/auth/csrf");assert(csrf.ok());
  const result=await page.request.post(base+"/api/auth/callback/credentials",{form:{csrfToken:(await csrf.json()).csrfToken,email:loginEmail,password:password!,json:"true"}});
  assert(result.ok());
  const session=(await(await page.request.get(base+"/api/auth/session")).json()).user;
  assert.equal(session.email,loginEmail);assert.equal(session.activeTenantId,tenantId);
}
async function viewportEvidence(page:Page,name:string){
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Horizontal overflow: "+name);
  await page.screenshot({path:out+"/"+name+".png",fullPage:false});
  // Expose bounded rendered evidence of isolated synthetic fixtures when binary
  // artifact retrieval is unavailable; retain the original lossless PNGs.
  if(["desktop-shortcuts","phone-shortcuts-390","desktop-right","desktop-search","desktop-expanded-1440","desktop-context","desktop-collapsed-1440","tablet-1024","tablet-768","mobile-390","mobile-more-390","mobile-personal-390","reader-390"].includes(name)){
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
      await geometry(252);await viewportEvidence(page,"desktop-expanded");
      for(const width of [1280,1920,1440]){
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
      await page.keyboard.press("Escape");
      await geometry(72);

      for(const width of [1920,1440,1280]){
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
      for(const width of [390,320,360,430]){
        await page.setViewportSize({width,height:844});
        const mobile=page.getByRole("navigation",{name:"Mobile Hauptnavigation"});
        const more=mobile.getByRole("button",{name:"Mehr"});await more.waitFor();
        assert.equal(await side.isVisible(),false);
        assert.deepEqual(await mobile.getByRole("link").allTextContents(),["Übersicht","Planung","Aufgaben"]);
        await mobile.getByRole("link",{name:"Übersicht"}).click();
        await page.waitForURL(u=>u.pathname==="/dashboard");
        await main.getByText("Mein Tag",{exact:true}).first().waitFor();
        assert.equal(await headerExpand.isVisible(),false);
        await viewportEvidence(page,"mobile-"+width);
        const moreStarted=performance.now();
        await more.click();const drawer=page.getByRole("region",{name:"Navigation"});await drawer.waitFor();
        timings.push({name:"mobile "+width+" More visible",elapsedMs:performance.now()-moreStarted});
        assert.equal(await main.isVisible(),false);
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
        await drawer.waitFor({state:"detached"});
        await page.keyboard.press("Escape");
        await searchDialog.waitFor({state:"hidden"});
        assert(await searchTrigger.evaluate(el=>el===document.activeElement));
        const closedSearch=page.locator("dialog[data-sce-navigation-search]");
        const closed=await closedSearch.evaluate(el=>{const style=getComputedStyle(el),previous=document.activeElement;el.querySelector("input")?.focus({preventScroll:true});return {open:(el as HTMLDialogElement).open,visibility:style.visibility,pointerEvents:style.pointerEvents,contentVisibility:style.contentVisibility,width:el.getBoundingClientRect().width,focusUnchanged:previous===document.activeElement};});
        assert(!closed.open&&closed.visibility==="hidden"&&closed.pointerEvents==="none"&&closed.contentVisibility==="visible"&&closed.width>0&&closed.focusUnchanged);
        await searchTrigger.click();await searchInput.waitFor();
        assert(await searchDialog.evaluate(el=>el.matches(":modal")&&getComputedStyle(el).contentVisibility==="visible"&&getComputedStyle(el,"::backdrop").display==="none"));
        await page.keyboard.press("Escape");await searchDialog.waitFor({state:"hidden"});
        assert(await searchTrigger.evaluate(el=>el===document.activeElement));
        assert(await main.isVisible(),"Search dismissal must restore the workspace, not reopen More");
        await more.click();await drawer.waitFor();
        await drawer.getByRole("button",{name:"Navigation schliessen"}).waitFor();
        const closeStarted=performance.now();await page.keyboard.press("Escape");
        await drawer.waitFor({state:"detached"});assert(await more.evaluate(el=>document.activeElement===el));
        timings.push({name:"mobile "+width+" More dismissed and focus restored",elapsedMs:performance.now()-closeStarted});
        const personal=mobile.getByRole("link",{name:"Aufgaben",exact:true});
        const personalStarted=performance.now();
        await personal.click();await page.waitForURL(u=>u.pathname==="/dashboard/aufgaben"&&u.searchParams.get("bereich")==="meine");
        await main.getByTestId("personal-actions-inbox").waitFor({state:"visible"});
        if(width===390)timings.push({name:"mobile 390 Tasks useful content",elapsedMs:performance.now()-personalStarted});
        assert.equal(await personal.getAttribute("aria-current"),"page");
        await viewportEvidence(page,"mobile-personal-"+width);
        if(width===390 || width===360){
          await more.click();await drawer.waitFor();
          await searchTrigger.click();await searchInput.waitFor();
          await exerciseDelayedSearch(searchInput,width===390?"success":"failure");
        }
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
    writeFileSync(out+"/timings.json",JSON.stringify(timings,null,2)+"\n");
    console.log("SCE_NAV_TIMINGS",JSON.stringify(timings));
  }finally{await browser.close()}
}
main().catch(error=>{console.error(error);process.exitCode=1}).finally(async()=>{await db.$disconnect();await pool.end()});
