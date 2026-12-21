import { sceStatusTone } from "@/lib/design-system/status-tone";
import type { TaskStatus } from "@prisma/client";
import { vereinsentwicklungTaskStatusBadgeClass } from "@/lib/club-development/vereinsentwicklung-task-status-presentation";

type Props = {
  status: TaskStatus;
  label: string;
};

export default function VereinsentwicklungWorkspaceTaskStatusPill({ status, label }: Props) {
  return <span data-sce-status-tone={sceStatusTone(label)} className={vereinsentwicklungTaskStatusBadgeClass(status)}>{label}</span>;
}