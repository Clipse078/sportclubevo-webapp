"use client";

import {Suspense,useCallback,useEffect,useMemo,useState} from "react";
import {NavigationSearchLauncher} from "@/components/sce/navigation/NavigationSearchLauncher";
import {PanelLeftOpen} from "lucide-react";
import {usePathname,useRouter,useSearchParams} from "next/navigation";
import {useTranslations} from "next-intl";
import {buildAppNavigationModelForUser,buildNavigationHref,resolveActiveAppNavigation} from "@/lib/nav/app-navigation-model";
import {adaptiveClubNavigation} from "@/lib/nav/adaptive-club-navigation";
import type {NavigationDomain} from "@/lib/nav/app-navigation-domains";
import type {NavCapabilityContext} from "@/lib/nav/nav-config";
import {PERMISSIONS,type PermissionKey} from "@/lib/permissions/permissions";
import {AdaptiveNavigationSurface,type AdaptiveLabels} from "@/components/sce/navigation/AdaptiveNavigationSurface";
import {SceGlobalUtilities} from "@/components/sce/navigation/SceGlobalUtilities";
import {SceTenantContextRail} from "@/components/sce/navigation/SceTenantIdentityBar";

type Props={permissionKeys:string[];navCapabilities?:NavCapabilityContext;clubName?:string;logoUrl?:string|null;
  firstName:string;lastName:string;email:string;imageUrl?:string|null};

function Inner({permissionKeys,navCapabilities,clubName,logoUrl,firstName,lastName,email,imageUrl}:Props){
  const pathname=usePathname(),router=useRouter(),search=useSearchParams();
  const location=pathname+"?"+search.toString(),[moreLocation,setMoreLocation]=useState<string|null>(null);
  const moreOpen=moreLocation===location;
  useEffect(()=>{
    // eslint-disable-next-line react-hooks/set-state-in-effect -- a history traversal must not resurrect an abandoned More page
    if(moreLocation!==null&&moreLocation!==location)setMoreLocation(null);
  },[location,moreLocation]);
  const setMoreOpen=useCallback((open:boolean)=>setMoreLocation(open?location:null),[location]);
  const t=useTranslations("AppShell");
  const model=useMemo(()=>buildAppNavigationModelForUser(permissionKeys as PermissionKey[],"club",navCapabilities),[permissionKeys,navCapabilities]);
  const active=useMemo(()=>resolveActiveAppNavigation(pathname,model,search),[pathname,model,search]);
  const hasTasks=permissionKeys.includes(PERMISSIONS.TASKS_VIEW);
  const nav=useMemo(()=>adaptiveClubNavigation(model,hasTasks||Boolean(navCapabilities?.personalActionsModule),hasTasks),
    [model,hasTasks,navCapabilities?.personalActionsModule]);
  const season=search.get("season");
  const resolveHref=useCallback((href:string)=>buildNavigationHref(href,season),[season]);
  const domainLabel=useCallback((domain:NavigationDomain)=>domain.id.startsWith("platform-")?domain.fallbackLabel:t(("domains."+domain.id) as "domains.dashboard"),[t]);
  const labels=useMemo<AdaptiveLabels>(()=>({navigation:t("drawerTitle"),areas:t("adaptive.areas"),expand:t("adaptive.expand"),collapse:t("adaptive.collapse"),
    dashboard:t("domains.dashboard"),overview:t("adaptive.overview"),personal:t("adaptive.personal"),tasks:t("adaptive.tasks"),
    planning:t("domains.planning"),more:t("more"),mobile:t("mobilePrimaryNavAria"),close:t("closeDrawer"),submenu:t("adaptive.submenu")}),[t]);
  const isMoreVisible=useCallback(()=>Boolean(document.querySelector('.sce-adaptive-navigation[data-more-open="true"]')),[]);
  const dismissMore=useCallback(()=>{if(isMoreVisible())setMoreOpen(false)},[isMoreVisible,setMoreOpen]);
  const navigateSearch=useCallback((href:string)=>router.push(href),[router]);
  const tenantRail=useMemo(()=><SceTenantContextRail displayClubName={clubName??"SportClubEvo"} logoUrl={logoUrl} platformWorkspace={false}
    homeHref={nav.dashboard?resolveHref(nav.dashboard.href):undefined}/>,[clubName,logoUrl,nav.dashboard,resolveHref]);
  // A phone More toggle should not rerender account and notification utilities.
  const utilities=useMemo(()=><SceGlobalUtilities platformWorkspace={false} {...{firstName,lastName,email,imageUrl}}
    trailingSlot={<NavigationSearchLauncher key={pathname} domains={model.domains} permissionKeys={permissionKeys} domainLabel={domainLabel} resolveHref={resolveHref}
      navigate={navigateSearch} underlayOpen={isMoreVisible} beforeOpen={dismissMore}/>}/>,
    [firstName,lastName,email,imageUrl,pathname,model,permissionKeys,domainLabel,resolveHref,navigateSearch,isMoreVisible,dismissMore]);
  return <AdaptiveNavigationSurface navigation={nav} {...{active,pathname,search,resolveHref,domainLabel,labels,moreOpen}} onMoreChange={setMoreOpen}
    renderHeader={({compact,expand,sidebarId})=><header className="sce-global-app-header sce-adaptive-header" data-testid="sce-global-navigation">
      <div className="sce-adaptive-header-start">
        {tenantRail}
        {compact&&<button type="button" className="sce-adaptive-header-expand" data-testid="sce-adaptive-header-expand"
          aria-controls={sidebarId} aria-expanded={false} onClick={expand}><PanelLeftOpen size={18} aria-hidden="true"/>{labels.expand}</button>}
      </div>
      {utilities}
    </header>}/>;
}
export default function AdaptiveClubNavigation(props:Props){
  return <Suspense fallback={null}><Inner {...props}/></Suspense>;
}
