/** @vitest-environment jsdom */
import { afterEach, expect, it, vi } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { KnowledgeWorkspaceNav } from "../KnowledgeWorkspaceNav";
vi.mock("next-intl/server", () => ({ getTranslations: async () => (key: string) => ({label:"Wissen & Unterlagen",files:"Dateien & Ordner",documentation:"Dokumentation"} as Record<string,string>)[key] }));
vi.mock("next/link", () => ({ default: ({ prefetch, ...props }: React.ComponentProps<"a"> & {prefetch?: boolean}) => <a {...props} data-prefetch={String(prefetch)} /> }));
afterEach(cleanup);
const files = PERMISSIONS.WORKSPACE_VIEW, doc = PERMISSIONS.TENANT_DOCUMENTATION_VIEW;
it("shows both destinations only when independently authorized and no prefetch", async () => {
  const ui = render(await KnowledgeWorkspaceNav({active:"files",permissionKeys:[files,doc]}));
  expect(screen.getByRole("link",{name:"Dateien & Ordner"})).toHaveAttribute("aria-current","page");
  expect(screen.getByRole("link",{name:"Dokumentation"})).toHaveAttribute("href","/dashboard/dokumentation");
  for(const link of screen.getAllByRole("link")) expect(link).toHaveAttribute("data-prefetch","false");
  ui.rerender(await KnowledgeWorkspaceNav({active:"documentation",permissionKeys:[files,PERMISSIONS.TENANT_DOCUMENTATION_EDIT]}));
  expect(screen.getByRole("link",{name:"Dokumentation"})).toHaveAttribute("aria-current","page");
});
it("does not advertise unauthorized destinations", async () => {
  for (const keys of [[files],[doc],[]]) expect(await KnowledgeWorkspaceNav({active:"files",permissionKeys:keys})).toBeNull();
});
