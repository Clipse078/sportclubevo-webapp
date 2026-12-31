import type { Editor } from "@tiptap/react";

/** An editor can outlive its view during route transitions. Keep the exact
 * listener target so cleanup never reads a detached ProseMirror view. */
export function listenForEditorKeydown(
  editor: Editor,
  listener: (event: KeyboardEvent) => void,
  capture = false,
) {
  let target: HTMLElement | undefined;
  const detach = () => {
    target?.removeEventListener("keydown", listener, capture);
    target = undefined;
  };
  const attach = () => {
    detach();
    if (editor.isDestroyed) return;
    target = editor.view.dom;
    target.addEventListener("keydown", listener, capture);
  };
  editor.on("mount", attach);
  editor.on("unmount", detach);
  attach();
  return () => {
    editor.off("mount", attach);
    editor.off("unmount", detach);
    detach();
  };
}
