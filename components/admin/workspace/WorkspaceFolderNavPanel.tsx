import { FolderClosed } from "lucide-react";
import { getTranslations } from "next-intl/server";

import { CreateRootFolderDialog } from "./CreateRootFolderDialog";
import { WorkspaceFolderTreePanel } from "./WorkspaceFolderTreePanel";
import { WorkspaceSidebarNavigation } from "./WorkspaceSidebarNavigation";
import type { WorkspaceFolderDto } from "@/lib/workspace/dto";

type Props = {
  folders: WorkspaceFolderDto[];
  selectedFolderId: string | null;
  canManage: boolean;
};

export async function WorkspaceFolderNavPanel({
  folders,
  selectedFolderId,
  canManage,
}: Props) {
  const t = await getTranslations("Workspace.folders");

  const tree =
    folders.length > 0 ? (
      <WorkspaceFolderTreePanel
        folders={folders}
        selectedFolderId={selectedFolderId}
        canManage={canManage}
      />
    ) : (
      <p className="px-3 py-3 text-xs text-[var(--text-2)]">{t("noFoldersTitle")}</p>
    );

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
      <div className="shrink-0 border-b border-[var(--border)] px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FolderClosed className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-[var(--text)]">{t("workspaceNavTitle")}</h2>
          </div>
          {canManage && selectedFolderId ? <CreateRootFolderDialog /> : null}
        </div>
      </div>
      <WorkspaceSidebarNavigation>{tree}</WorkspaceSidebarNavigation>
    </div>
  );
}
