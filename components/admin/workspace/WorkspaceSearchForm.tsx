"use client";

import { useRouter } from "next/navigation";
import { useTransition, type FormEvent, type ReactNode } from "react";

const workspacePath = "/dashboard/workspace";

/** Preserve the native GET form for the pre-hydration/no-JS path. After
 * hydration, submit the same URL through the existing App Router layout
 * instead of reloading the entire signed-in document and its assets. */
export function WorkspaceSearchForm({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function submit(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    const data = new FormData(form);
    const params = new URLSearchParams();
    for (const name of ["q", "type", "sort"] as const) {
      const value = data.get(name);
      if (typeof value === "string") params.set(name, value);
    }
    event.preventDefault();
    startTransition(() => router.push(workspacePath + "?" + params.toString()));
  }

  return (
    <form
      action={workspacePath}
      method="get"
      onSubmit={submit}
      aria-busy={pending}
      className="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2 lg:flex lg:flex-wrap"
      data-testid="workspace-global-search-form"
    >
      {children}
    </form>
  );
}
