/** CR084: a presentation of the existing authorized model, never a role policy. */
import type {AppNavigationModel, ActiveAppNavigation, DomainSecondaryNavItem} from "./app-navigation-model";
import {resolveDomainSecondaryNavItems, resolveDomainPanelRightColumnEntries, isDomainPanelSecondaryItemRouteActive} from "./app-navigation-model";
import {resolveExplorerGroupsForDomain, resolveExplorerModulesForDomain} from "./app-navigation-explorer";
import type {NavigationDomain} from "./app-navigation-domains";
import type {NavItemChild} from "./nav-config";
import {buildAufgabenBereichHref} from "@/lib/personal-actions/aufgaben-scope";

export type AdaptiveEntry = DomainSecondaryNavItem & {links: NavItemChild[]};
export type AdaptiveGroup = {domain: NavigationDomain; entries: AdaptiveEntry[]};
export type AdaptiveShortcut = {key:"dashboard"|"personal"|"planning";href:string;icon:string};

function distinctLinks(links: NavItemChild[], excluding: string) {
  const seen = new Set([excluding]);
  return links.filter(link=>!seen.has(link.href) && Boolean(seen.add(link.href)));
}

export function adaptiveClubNavigation(model:AppNavigationModel, personalInbox:boolean, taskManagement:boolean) {
  const dashboard = model.domains.find(d=>d.id==="dashboard")?.defaultDestination;
  const planning = model.domains.find(d=>d.id==="planning");
  const tasks = model.destinations.find(d=>d.key==="aufgaben");
  const personal = personalInbox && tasks ? buildAufgabenBereichHref("meine",tasks.href) : null;
  const management = taskManagement && tasks ? buildAufgabenBereichHref("verwaltung",tasks.href) : null;
  const groups:AdaptiveGroup[] = model.domains.filter(domain=>domain.id!=="dashboard").map(domain=>{
    const explorer=resolveExplorerGroupsForDomain(domain);
    const mapped=resolveDomainSecondaryNavItems(domain);
    const entries:AdaptiveEntry[]=mapped.flatMap(item=>{
      if(item.key==="aufgaben"&&personal&&!management)return [];
      if(item.key==="aufgaben"&&management)return [{...item,href:management,links:[]}];
      const modules=explorer?.find(group=>group.id===item.headerGroupId)?.modules ??
        resolveExplorerModulesForDomain(domain).filter(module=>module.key===item.key);
      const links = distinctLinks([
        ...resolveDomainPanelRightColumnEntries(domain,item),
        ...modules.flatMap(module=>[{key:module.key,label:module.label,href:module.href},...module.children]),
      ],item.href);
      return [{...item,links}];
    });
    // Include explorer-only groups in the same explicit tree, not a second overlay.
    // Canonical hidden local tabs (e.g. Vereinsentwicklung) remain in the page and search.
    for(const group of explorer??[]){
      if(mapped.some(item=>item.headerGroupId===group.id))continue;
      const links=group.modules.flatMap(module=>[{key:module.key,label:module.label,href:module.href},...module.children]);
      const first=links[0];
      if(first)entries.push({...first,key:group.id,label:group.label,links:distinctLinks(links,first.href)});
    }
    // Preserve an authorized domain's default even if it has no secondary destinations.
    if(!entries.length&&domain.destinations.some(d=>d.key!=="aufgaben"||!personal)){
      entries.push({...domain.defaultDestination,links:distinctLinks(domain.defaultDestination.children??[],domain.defaultDestination.href)});
    }
    return {domain,entries};
  }).filter(group=>group.entries.length>0);
  const shortcuts:AdaptiveShortcut[] = [];
  if(dashboard)shortcuts.push({key:"dashboard",href:dashboard.href,icon:"dashboard"});
  if(planning)shortcuts.push({key:"planning",href:planning.defaultDestination.href,icon:planning.l1SceIconKey});
  if(personal||management)shortcuts.push({key:"personal",href:personal??management!,icon:"tasks"});
  return {groups,shortcuts,personal,management,dashboard};
}

export function personalShortcutActive(pathname:string,search:URLSearchParams,personal:string|null) {
  return Boolean(personal && (pathname==="/dashboard/aufgaben"||pathname.startsWith("/dashboard/aufgaben/"))
    && !["verwaltung","anforderungen"].includes(search.get("bereich")??""));
}

export function adaptiveEntryActive(pathname:string,search:URLSearchParams,active:ActiveAppNavigation,group:AdaptiveGroup,entry:AdaptiveEntry,personal:string|null) {
  if(active.activeDomainId!==group.domain.id)return false;
  if(entry.key==="aufgaben"&&personalShortcutActive(pathname,search,personal))return false;
  return isDomainPanelSecondaryItemRouteActive(pathname,group.domain,entry,active.activeDestinationKey,active.activeChildKey,resolveDomainSecondaryNavItems(group.domain)) ||
    entry.links.some(link=>link.key===active.activeDestinationKey || link.key===active.activeChildKey);
}
