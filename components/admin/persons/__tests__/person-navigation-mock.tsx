import { useSyncExternalStore, type ComponentPropsWithoutRef } from "react";
import { vi } from "vitest";

let query = "";
const listeners = new Set<() => void>();

function navigate(href: string) {
  query = new URL(href, "http://local").search;
  listeners.forEach(notify => notify());
}

export function resetPersonNavigation() {
  query = "";
}

export const personNavigation = {
  useRouter: () => ({ refresh: vi.fn(), push: navigate, replace: navigate, back: vi.fn() }),
  usePathname: () => "/dashboard/persons/person-1",
  useSearchParams: () => new URLSearchParams(useSyncExternalStore(
    notify => { listeners.add(notify); return () => { listeners.delete(notify); }; },
    () => query,
  )),
};

/** In jsdom, simulate the App Router's Link transition only if not prevented. */
export function PersonMockLink({ href, onClick, prefetch, ...props }: ComponentPropsWithoutRef<"a"> & {
  href: string;
  prefetch?: boolean;
}) {
  void prefetch;
  return <a {...props} href={href} onClick={event => {
    onClick?.(event);
    if (!event.defaultPrevented) {
      event.preventDefault();
      navigate(href);
    }
  }}/>;
}
