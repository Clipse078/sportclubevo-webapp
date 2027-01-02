"use client";

import styles from "./CreationPanel.module.css";
import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { useSceModalDialog } from "@/lib/ui/use-sce-modal-dialog";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";
import { SceModalOverlay } from "@/components/ui/SceModalOverlay";
import {
  SCE_DIALOG_BODY,
  SCE_DIALOG_FOOTER,
  SCE_DIALOG_HEADER,
  SCE_DIALOG_PANEL_BASE,
  SCE_DIALOG_SIZE_LG,
  SCE_DIALOG_SIZE_MD,
  SCE_DIALOG_VARIANT_COMPACT,
  SCE_DIALOG_VARIANT_FORM,
  SCE_DIALOG_VARIANT_STANDARD,
  SCE_DIALOG_VARIANT_WORKSPACE,
  SCE_DIALOG_MOBILE_VIEWPORT_SHELL,
} from "@/lib/shell/responsive-layout";
import { SCE_DIALOG_CLOSE_BUTTON_CLASS } from "@/lib/design-system/sce-action-dialog-micro-ux";
import { SCE_DIALOG_MOBILE_SHELL_CLASS } from "@/lib/design-system/sce-responsive-accessibility-micro-ux";

export type DialogSize = "sm" | "md" | "standard" | "lg" | "xl" | "workspace";

export type DialogProps = {
  /** Controls visibility. */
  open: boolean;
  /** Called when the dialog requests to be closed (Escape, backdrop click, X button). */
  onClose: () => void;
  /** Dialog heading. */
  title: string;
  /** Optional supporting text rendered below the title. */
  description?: string;
  /** Dialog body content. */
  children?: ReactNode;
  /** Optional footer slot — typically holds action buttons. */
  footer?: ReactNode;
  /** Maximum width preset. @default "md" */
  size?: DialogSize;
  presentation?: "center" | "create";
  /** When "flex", body does not scroll — child layout owns a single scroll region. */
  bodyLayout?: "scroll" | "flex";
  /** Optional override for dialog body layout classes. */
  bodyClassName?: string;
  /** Optional override for dialog panel shell classes. */
  panelClassName?: string;
  /** Optional override for dialog header region classes. */
  headerClassName?: string;
  /** Optional override for dialog description typography classes. */
  descriptionClassName?: string;
  /** Optional override for dialog footer region classes. */
  footerClassName?: string;
  /** Elevated stack layer for subordinate dialogs over an existing modal (e.g. Activity Composer). */
  stackLayer?: "default" | "elevated";
};

const sizeClass: Record<DialogSize, string> = {
  sm: SCE_DIALOG_VARIANT_COMPACT,
  md: SCE_DIALOG_SIZE_MD,
  standard: SCE_DIALOG_VARIANT_STANDARD,
  lg: SCE_DIALOG_SIZE_LG,
  xl: SCE_DIALOG_VARIANT_FORM,
  workspace: SCE_DIALOG_VARIANT_WORKSPACE,
};

/**
 * Dialog
 *
 * Minimal accessible modal dialog primitive.
 * No external dependency — built on native <dialog> semantics.
 *
 * - Traps focus within the dialog while open.
 * - Closes on Escape key or backdrop click.
 * - Renders into the current React tree; wrap in a portal if needed.
 *
 * Usage:
 *   <Dialog
 *     open={isOpen}
 *     onClose={() => setOpen(false)}
 *     title="Eintrag löschen"
 *     description="Diese Aktion kann nicht rückgängig gemacht werden."
 *     footer={
 *       <>
 *         <Button variant="secondary" onClick={() => setOpen(false)}>Abbrechen</Button>
 *         <Button variant="danger" onClick={handleDelete}>Löschen</Button>
 *       </>
 *     }
 *   >
 *     <p>Möchtest du diesen Eintrag wirklich löschen?</p>
 *   </Dialog>
 */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
  presentation = "center",
  bodyLayout = "scroll",
  bodyClassName,
  panelClassName,
  headerClassName,
  descriptionClassName,
  footerClassName,
  stackLayer = "default",
}: DialogProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);

  useSceModalDialog({
    open,
    onClose,
    panelRef,
    initialFocusRef: titleRef,
  });

  function handlePanelKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    // The portal stops Escape before the document listener. Close only this dialog.
    if (e.key !== "Escape") return;
    e.stopPropagation();
    if (e.defaultPrevented || e.nativeEvent.isComposing) return;
    e.preventDefault();
    onClose();
  }

  return (
    <SceModalOverlay
      contentViewportClassName={cn("sce-modal-overlay-dialog-viewport", presentation === "create" ? styles.viewport : undefined)}
      open={open}
      onBackdropClick={onClose}
      initialFocusRef={titleRef}
      stackLayer={stackLayer}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="sce-dialog-title"
        aria-describedby={description ? "sce-dialog-desc" : undefined}
        onKeyDown={handlePanelKeyDown}
        className={cn(
          SCE_DIALOG_PANEL_BASE,
          SCE_DIALOG_MOBILE_VIEWPORT_SHELL,
          SCE_DIALOG_MOBILE_SHELL_CLASS,
          sizeClass[size],
          panelClassName,
        )}
        data-sce-create-panel={presentation === "create" ? "true" : undefined}
        data-sce-dialog-shell
        data-sce-dialog-mobile-adaptive="true"
      >
        {/* Header */}
        <div className={cn(SCE_DIALOG_HEADER, headerClassName)}>
          <div className="min-w-0 flex-1">
            <h2
              ref={titleRef}
              id="sce-dialog-title"
              tabIndex={-1}
              className="text-base font-semibold text-[var(--foreground)] outline-none"
            >
              {title}
            </h2>
            {description && (
              <p
                id="sce-dialog-desc"
                className={cn("mt-1 text-sm text-[var(--text-2)]", descriptionClassName)}
              >
                {description}
              </p>
            )}
          </div>

          <button
            type="button"
            aria-label="Dialog schließen"
            onClick={onClose}
            className={SCE_DIALOG_CLOSE_BUTTON_CLASS}
            data-sce-dialog-close
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        {children !== undefined && (
          <div
            className={cn(
              SCE_DIALOG_BODY,
              bodyLayout === "flex" && "flex min-h-0 flex-1 flex-col overflow-hidden",
              bodyClassName,
            )}
          >
            {children}
          </div>
        )}

        {/* Footer */}
        {footer && <div className={cn(SCE_DIALOG_FOOTER, footerClassName)}>{footer}</div>}
      </div>
    </SceModalOverlay>
  );
}
