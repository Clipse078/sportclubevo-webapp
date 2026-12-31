// @vitest-environment jsdom
import type { Editor } from "@tiptap/react";
import { expect, it, vi } from "vitest";
import { listenForEditorKeydown } from "../editor-keydown";

it.each([false, true])("keeps keyboard handling scoped to the mounted view (capture=%s)", capture => {
  const events = new Map<string, () => void>();
  let dom: HTMLElement | null = null;
  const editor = {
    get isDestroyed() { return !dom; },
    get view() {
      if (!dom) throw new Error("detached view");
      return { dom };
    },
    on: (name: string, fn: () => void) => events.set(name, fn),
    off: (name: string, fn: () => void) => {
      expect(events.get(name)).toBe(fn);
      events.delete(name);
    },
  } as unknown as Editor;
  const handler = vi.fn();
  const stop = listenForEditorKeydown(editor, handler, capture);
  const first = document.createElement("div");
  const second = document.createElement("div");
  const press = (element: HTMLElement) => element.dispatchEvent(new KeyboardEvent("keydown", { key: "k" }));
  dom = first;
  events.get("mount")!();
  press(first);
  expect(handler).toHaveBeenCalledTimes(1);
  dom = null;
  events.get("unmount")!();
  press(first);
  expect(handler).toHaveBeenCalledTimes(1);
  dom = second;
  events.get("mount")!();
  press(second);
  expect(handler).toHaveBeenCalledTimes(2);
  dom = null;
  stop();
  press(second);
  expect(handler).toHaveBeenCalledTimes(2);
  expect(events.size).toBe(0);
});
