// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WorkspaceSearchPanel } from "../WorkspaceSearchPanel";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
afterEach(() => { cleanup(); push.mockClear(); });

vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key:string) => ({
    title:"Dateien und Ordner suchen", placeholder:"Dateien und Ordner suchen …",
    type:"Dateityp (gesamter Workspace)",sort:"Sortierung (gesamter Workspace)",
    submit:"Suchen",clear:"Suche löschen", all:"Alle Typen", name:"Name",
  } as Record<string,string>)[key] ?? key,
}));

describe("global authorized workspace search control layout",()=>{
  it("keeps keyboard and DOM order in the compact two-row grid and preserves native GET",async()=>{
    render(await WorkspaceSearchPanel({input:{q:"",type:"all",sort:"name"}}));
    const form=screen.getByTestId("workspace-global-search-form") as HTMLFormElement;
    expect(form.getAttribute("action")).toBe("/dashboard/workspace");
    expect(form.method).toBe("get");
    const input=screen.getByRole("searchbox",{name:"Dateien und Ordner suchen"}) as HTMLInputElement;
    const type=screen.getByRole("combobox",{name:"Dateityp (gesamter Workspace)"}) as HTMLSelectElement;
    const sort=screen.getByRole("combobox",{name:"Sortierung (gesamter Workspace)"}) as HTMLSelectElement;
    const submit=screen.getByRole("button",{name:"Suchen"});
    expect(Array.from(form.elements)).toEqual([input,type,sort,submit]);
    expect(input.required).toBe(true);
    expect(input.maxLength).toBe(120);
    expect(type.value).toBe("all");
    expect(sort.value).toBe("name");
    expect(form.className).toContain("grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]");
    expect(input.closest("label")?.className).toContain("col-span-3");
    expect(input.closest("label")?.className).toContain("min-h-11");
    expect(submit.className).toContain("min-w-11");
    expect(screen.queryByRole("checkbox")).toBeNull();
  });

  it("keeps existing query and filters in native form fields and offers explicit clear",async()=>{
    render(await WorkspaceSearchPanel({input:{q:"synthetic",type:"pdf",sort:"modified"}}));
    const form=screen.getByTestId("workspace-global-search-form") as HTMLFormElement;
    expect(Array.from(new FormData(form).entries())).toEqual([["q","synthetic"],["type","pdf"],["sort","modified"]]);
    expect(screen.getByRole("link",{name:"Suche löschen"}).getAttribute("href")).toBe("/dashboard/workspace");
  });
  it("enhances a hydrated submission with the same encoded GET URL and only the search fields",async()=>{
    render(await WorkspaceSearchPanel({input:{q:"",type:"all",sort:"name"}}));
    const form=screen.getByTestId("workspace-global-search-form");
    fireEvent.change(screen.getByRole("searchbox",{name:"Dateien und Ordner suchen"}),{target:{value:"A & B / Ü"}});
    fireEvent.change(screen.getByRole("combobox",{name:"Dateityp (gesamter Workspace)"}),{target:{value:"pdf"}});
    fireEvent.change(screen.getByRole("combobox",{name:"Sortierung (gesamter Workspace)"}),{target:{value:"modified"}});
    const extra=document.createElement("input");
    extra.name="tenantId";
    extra.value="forged";
    form.append(extra);
    fireEvent.submit(form);
    extra.remove();
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith("/dashboard/workspace?q=A+%26+B+%2F+%C3%9C&type=pdf&sort=modified");
  });
});
