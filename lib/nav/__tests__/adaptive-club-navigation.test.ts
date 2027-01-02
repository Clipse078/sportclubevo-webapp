import {describe,expect,it} from "vitest";
import {readFileSync} from "node:fs";
import {buildAppNavigationModelForUser,buildNavigationHref,resolveActiveAppNavigation} from "../app-navigation-model";
import {adaptiveClubNavigation,adaptiveEntryActive,personalShortcutActive} from "../adaptive-club-navigation";
import {PERMISSIONS,type PermissionKey} from "@/lib/permissions/permissions";
import {CLUB_VEREIN_L2_LABEL_ORDER} from "../nav-ia-v2/target-ia-matrix";
const admin=Object.values(PERMISSIONS);
const caps={vereinsleitungWorkspace:true,personalActionsModule:true};
function hrefs(nav:ReturnType<typeof adaptiveClubNavigation>){
  return new Set([...nav.shortcuts.map(s=>s.href),...nav.groups.flatMap(g=>g.entries.flatMap(e=>[e.href,...e.links.map(l=>l.href)]))]);
}
describe("CR084 canonical adaptive projection",()=>{
  it.each([
    ["admin",admin,caps,true,true],
    ["coach",[PERMISSIONS.TEAMS_VIEW,PERMISSIONS.TRAININGS_VIEW],{},false,false],
    ["parent",[],{personalActionsModule:true},true,false],
    ["tasks",[PERMISSIONS.TASKS_VIEW],{},true,true],
    ["mixed",[PERMISSIONS.TASKS_VIEW,PERMISSIONS.TRAININGS_VIEW,PERMISSIONS.ROLES_VIEW],{personalActionsModule:true},true,true],
    ["delegated admin",[PERMISSIONS.ROLES_VIEW],{},false,false],
    ["revoked",[],{},false,false],
  ] as const)("preserves authorized canonical routes and excludes unauthorized hrefs for %s",(_name,keys,capabilities,personal,management)=>{
    const model=buildAppNavigationModelForUser([...keys] as PermissionKey[],"club",capabilities);
    const nav=adaptiveClubNavigation(model,personal,management);
    const urls=hrefs(nav);
    const canonical=new Set(model.destinations.flatMap(d=>[d.href,...(d.children??[]).map(c=>c.href)]));
    for(const href of canonical){
      if(href==="/dashboard/aufgaben"){expect(urls.has(href)||urls.has(href+"?bereich=meine")||urls.has(href+"?bereich=verwaltung")).toBe(true);continue;}
      expect(urls.has(href),href).toBe(true);
    }
    for(const href of urls){
      expect(canonical.has(href)||href.startsWith("/dashboard/aufgaben?bereich=")&&canonical.has("/dashboard/aufgaben"),href).toBe(true);
    }
    expect(Boolean(nav.personal)).toBe(personal);
    expect(Boolean(nav.management)).toBe(management);
  });
  it("preserves ordered club groups and direct meetings without duplicate club-development views",()=>{
    const nav=adaptiveClubNavigation(buildAppNavigationModelForUser(admin,"club",caps),true,true);
    const club=nav.groups.find(g=>g.domain.id==="club")!;
    expect(club.entries.map(e=>e.label)).toEqual([...CLUB_VEREIN_L2_LABEL_ORDER]);
    const development=club.entries[0]!;
    expect(development.href).toBe("/vereinsleitung/club-entwicklung");
    expect(development.links.map(l=>l.href)).toEqual(["/vereinsleitung/meetings"]);
  });
  it("keeps mobile order independent of the active route and distinguishes management from personal",()=>{
    const model=buildAppNavigationModelForUser(admin,"club",caps),nav=adaptiveClubNavigation(model,true,true);
    expect(nav.shortcuts.map(s=>s.key)).toEqual(["dashboard","planning","personal"]);
    expect(nav.personal).toBe("/dashboard/aufgaben?bereich=meine");
    expect(nav.management).toBe("/dashboard/aufgaben?bereich=verwaltung");
    expect(personalShortcutActive("/dashboard/aufgaben",new URLSearchParams(),nav.personal)).toBe(true);
    expect(personalShortcutActive("/dashboard/aufgaben",new URLSearchParams("bereich=verwaltung"),nav.personal)).toBe(false);
    for(const path of ["/dashboard/teams","/dashboard/registrations/warteliste","/dashboard/finance"]){
      const search=new URLSearchParams(),active=resolveActiveAppNavigation(path,model,search);
      const selected=nav.groups.flatMap(g=>g.entries.filter(e=>adaptiveEntryActive(path,search,active,g,e,nav.personal)));
      expect(selected.length,path).toBe(1);
    }
  });
  it("keeps query, fragments and explicit season while carrying the current season",()=>{
    expect(buildNavigationHref("/dashboard/aufgaben?bereich=meine&filter=tasks#today","2026/2027")).toBe("/dashboard/aufgaben?bereich=meine&filter=tasks&season=2026%2F2027#today");
    expect(buildNavigationHref("/dashboard/mitglieder?datenschutz=1","2026")).toBe("/dashboard/mitglieder?datenschutz=1&season=2026");
    expect(buildNavigationHref("/dashboard/teams?season=2025","2026")).toBe("/dashboard/teams?season=2025");
    expect(buildNavigationHref("/vereinsleitung/material?batch=1","2026")).toBe("/vereinsleitung/material?batch=1");
  });
  it("wires only the authenticated club shell and resets on effective identity scope changes",()=>{
    const layout=readFileSync("app/(admin)/layout.tsx","utf8");
    expect(layout).toContain('identity.workspaceContext === "platform" ? PlatformAppShellNavigation : AdaptiveClubNavigation');
    expect(layout).not.toContain('import AppShellNavigation from');
    const platform=readFileSync("components/admin/layout/PlatformAppShellNavigation.tsx","utf8");
    expect(platform).toContain('import("./AppShellNavigation")');
    expect(layout).toContain("session.user.id, actorUserId, activeTenantId, session.user.activeMembershipId, workspaceContext");
    const css=readFileSync("app/(admin)/adaptive-club-navigation.css","utf8");
    expect(css).toContain("margin-inline-start: var(--sce-adaptive-inset)");
    expect(css).toContain("html[data-meeting-sitzungsmodus-focus]");
  });
});
