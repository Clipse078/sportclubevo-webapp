import { allowRoutePrefetch } from "./route-prefetch-policy";

// Only the drawer code is warmed. Routes still require individual intent.
export function scheduleMobileDrawer(warm: () => void) {
  if (!window.requestIdleCallback || !allowRoutePrefetch()) return;
  const eligible = () => document.visibilityState === "visible" &&
    window.matchMedia?.("(max-width: 1023px)").matches && allowRoutePrefetch();
  if (!eligible()) return;
  let timer: number | undefined;
  let idle: number | undefined;
  function afterLoad() {
    timer = window.setTimeout(() => {
      if (!eligible()) return;
      idle = window.requestIdleCallback(() => {
        if (eligible()) warm();
      });
    }, 2500);
  }
  if (document.readyState === "complete") afterLoad();
  else window.addEventListener("load", afterLoad, { once: true });
  return () => {
    window.removeEventListener("load", afterLoad);
    window.clearTimeout(timer);
    if (idle !== undefined) window.cancelIdleCallback(idle);
  };
}
