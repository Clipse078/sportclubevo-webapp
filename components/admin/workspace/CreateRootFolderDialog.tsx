"use client";

import { CreateWorkspaceFolderDialog } from "./CreateWorkspaceFolderDialog";

/** Tree-header control for creating a root folder. */
export function CreateRootFolderDialog({ prominent = false }: { prominent?: boolean }) {
  return <CreateWorkspaceFolderDialog mode="root" prominent={prominent} />;
}
