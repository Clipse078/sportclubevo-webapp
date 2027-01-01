"use client";

import { lazy } from "react";

// Only an explicit open intent mounts these modules. Keep route SSR and the
// row controls available independently of the management dialog chunks.
export const WorkspaceAccessManagementDialog = lazy(() => import("./WorkspaceAccessManagementDialog").then(module => ({ default: module.WorkspaceAccessManagementDialog })));
export const WorkspaceDocumentVersionHistoryDialog = lazy(() => import("./WorkspaceDocumentVersionHistoryDialog").then(module => ({ default: module.WorkspaceDocumentVersionHistoryDialog })));
export const WorkspaceDocumentRenameDialog = lazy(() => import("./WorkspaceDocumentRenameDialog").then(module => ({ default: module.WorkspaceDocumentRenameDialog })));
export const WorkspaceDocumentMoveDialog = lazy(() => import("./WorkspaceDocumentMoveDialog").then(module => ({ default: module.WorkspaceDocumentMoveDialog })));
