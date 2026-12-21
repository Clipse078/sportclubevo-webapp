import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function readSrc(relative: string) {
  return readFileSync(join(process.cwd(), relative), "utf8");
}

describe("SCE-CD-03R4 — protocol document contrast (scoped surface)", () => {
  it("print view pins readable slate text on white document surface", () => {
    const printView = readSrc("components/admin/meetings/workspace/MeetingProtocolPrintView.tsx");
    expect(printView).toContain("sce-protocol-document");
    expect(printView).toContain("bg-white");
    expect(printView).toContain("text-slate-900");
    expect(printView).not.toContain("text-[var(--foreground)]");
    expect(printView).toMatch(/print:bg-white/);
    expect(printView).toMatch(/print:text-slate-900/);
  });

  it("scopes the white tokens to the standalone protocol, including its header and details", () => {
    const printView = readSrc("components/admin/meetings/workspace/MeetingProtocolPrintView.tsx");
    const css = readSrc("components/admin/meetings/workspace/Protocol.module.css");
    const globals = readSrc("app/globals.css");
    expect(printView).toContain('data-sce-theme="white"');
    expect(printView).toContain('sce-theme-white');
    expect(globals).toMatch(/\[data-sce-theme="white"\]\s*\{[\s\S]*?--surface-2:\s*#f8fafc/);
    expect(css).toMatch(/\.canvas header\s*\{[^}]*background: var\(--surface-2, #f8fafc\)/);
    expect(css).toMatch(/\.canvas dl\s*\{[^}]*background: var\(--surface-2, #f8fafc\)/);
    expect(css).toMatch(/\.canvas\s*\{[^}]*background: #fff; width: 100%/);
    expect(css).toMatch(/\.canvas > article\s*\{[^}]*width: 100%; max-width: 62rem; margin-inline: auto/);
  });

  it("allocates readable pending-task columns, stacks on smaller screens and preserves the print area", () => {
    const printView = readSrc("components/admin/meetings/workspace/MeetingProtocolPrintView.tsx");
    const css = readSrc("components/admin/meetings/workspace/Protocol.module.css");
    expect(printView).toContain("styles.pendenzenTable");
    for (const heading of ["Titel", "Quelle", "Verantwortlich", "Termin", "Status"]) {
      expect(printView).toMatch(new RegExp('<th scope="col"[^>]*>' + heading + '</th>'));
    }
    expect(css).toMatch(/\.pendenzenTable\s*\{[^}]*table-layout: fixed;\s*width: 100%/);
    const widths = [...css.matchAll(/\.pendenzenTable th:nth-child\((\d)\)\s*\{ width: (\d+)%; \}/g)].map((match) => Number(match[2]));
    expect(widths).toEqual([38, 14, 19, 17, 12]);
    expect(widths.reduce((sum, width) => sum + width, 0)).toBe(100);
    expect(css).toContain("overflow-wrap: normal; word-break: normal");
    expect(css).toMatch(/\.pendenzenTable td:nth-child\(4\)\s*\{ white-space: nowrap/);
    expect(css).toMatch(/@media screen and \(max-width: 900px\)\s*\{[\s\S]*?\[data-testid="protocol-pendenzen"\] :is\(table,tbody,tr,td\)\s*\{ display: block/);
    expect(css).toMatch(/@media print\s*\{[\s\S]*?\.canvas > article\s*\{ width: 100%; max-width: none; margin: 0; padding: 0/);
  });

  it("links the summary to document sections and omits screen navigation in print", () => {
    const view = readSrc("components/admin/meetings/workspace/MeetingProtocolPrintView.tsx");
    const css = readSrc("components/admin/meetings/workspace/Protocol.module.css");
    for (const id of ["teilnehmende","traktanden","pendenzen"]) {
      expect(view).toContain('href="#' + id + '"');
      expect(view).toContain('id="' + id + '"');
    }
    expect(css).toContain("color-scheme: light");
    expect(css).toMatch(/@media print\s*\{[\s\S]*?\.shortcuts \{ display: none/);
  });

  it("retains action details and shares status colours across decisions and tasks", () => {
    const view = readSrc("components/admin/meetings/workspace/MeetingProtocolPrintView.tsx");
    for (const field of ["action.description","action.expectedOutcome","action.ownerLabel","action.dueDateLabel","action.statusLabel","decision.statusLabel","row.statusLabel"]) {
      expect(view).toContain(field);
    }
    expect(view).toContain('data-sce-status-tone={sceStatusTone(label)}');
    expect(view).toContain('href="#massnahmen"');
    expect(view).toContain('id="massnahmen"');
  });

  it("print route layout keeps neutral document canvas", () => {
    const layout = readSrc("app/(print)/layout.tsx");
    expect(layout).toContain("bg-white");
    expect(layout).toContain("text-neutral-900");
  });
});
