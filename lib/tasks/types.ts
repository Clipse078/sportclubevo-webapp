import type {
  TaskContextType,
  TaskPriority,
  TaskStatus,
  TaskVisibilityScope,
} from "@prisma/client";

export type TaskAuthScope = {
  memberOrgUnitIds: readonly string[];
  permissionReadOrgUnitIds: readonly string[];
  permissionManageOrgUnitIds: readonly string[];
};

export type TaskAssigneeDto = {
  imageUrl?: string | null;
  resolvedPerson?: boolean;
  userId: string;
  firstName: string;
  lastName: string;
  /** Canonical Person-first label for responsibility UI. */
  displayName: string;
  assignedAt: string;
};

export type TaskParentSummaryDto = {
  id: string;
  title: string;
};

export type TaskDto = {
  id: string;
  tenantId: string;
  title: string;
  description: string | null;
  status: TaskStatus;
  priority: TaskPriority;
  dueAt: string | null;
  reminder1At: string | null;
  reminder2At: string | null;
  reminder1PresetKey: string | null;
  reminder2PresetKey: string | null;
  completedAt: string | null;
  contextType: TaskContextType | null;
  contextId: string | null;
  primaryInitiativeId: string | null;
  parentTaskId: string | null;
  taskSeriesId: string | null;
  orgUnitId: string | null;
  visibilityScope: TaskVisibilityScope;
  createdByUserId: string | null;
  createdAt: string;
  updatedAt: string;
  assignees: TaskAssigneeDto[];
  /** Tenant-prefixed reference when configured (e.g. FCA-123); otherwise legacy SCE-… */
  publicReference: string | null;
};

export type PersonalTaskDto = TaskDto & {
  parentTask: TaskParentSummaryDto | null;
};

export type TaskProgressDto = {
  completedCount: number;
  totalCount: number;
  percent: number;
  label: string;
};

export type TaskReminderMutationInput = {
  reminder1At?: Date | null;
  reminder2At?: Date | null;
  reminder1PresetKey?: string | null;
  reminder2PresetKey?: string | null;
};

export type CreateTaskInput = {
  title: string;
  description?: string | null;
  priority?: TaskPriority;
  dueAt?: Date | null;
} & TaskReminderMutationInput & {
  contextType?: TaskContextType | null;
  contextId?: string | null;
  assigneeUserIds?: string[];
  orgUnitId?: string | null;
  orgUnitGrantIds?: string[];
  viewerUserGrantIds?: string[];
  visibilityScope?: TaskVisibilityScope;
  /** AUFGABEN-03B occurrence idempotency or meeting bridge keys (must be unique per tenant). */
  seriesOccurrenceKey?: string | null;
};

/** AUFGABEN-06P — compact Meine Aufgaben creation (canonical Task, CLUB visibility default). */
export type CreateQuickTaskInput = {
  title: string;
  description?: string | null;
  priority?: TaskPriority;
  dueAt?: Date | null;
  assigneeUserIds: string[];
} & TaskReminderMutationInput;

export type CreateSubtaskInput = {
  title: string;
  description?: string | null;
  priority?: TaskPriority;
  dueAt?: Date | null;
  assigneeUserIds?: string[];
} & TaskReminderMutationInput;

export type UpdateTaskInput = {
  title?: string;
  expectedTitle?: string;
  description?: string | null;
  priority?: TaskPriority;
  dueAt?: Date | null;
  status?: TaskStatus;
  /** SCE-TASK-01 — convert a subtask back to a standalone Aufgabe when authorized. */
  detachFromParent?: boolean;
} & TaskReminderMutationInput & {
  contextType?: TaskContextType | null;
  contextId?: string | null;
  orgUnitId?: string | null;
  orgUnitGrantIds?: string[];
  viewerUserGrantIds?: string[];
  visibilityScope?: TaskVisibilityScope;
};

export type ListTasksFilter = {
  status?: TaskStatus | TaskStatus[];
  openOnly?: boolean;
  /** When true, only root tasks (no parentTaskId). */
  rootsOnly?: boolean;
  /** Max rows after personal ordering (dashboard preview, etc.). */
  limit?: number;
  /** Reference time for personal urgency ordering (tests / SSR snapshots). */
  now?: Date;
};

export type TaskServiceContext = {
  tenantId: string;
  userId: string;
  permissionKeys: readonly string[];
  /** Tenant-wide public reference short code (e.g. FCA); optional in unit tests. */
  tenantPublicReferenceShortCode?: string | null;
  /** Hydrated by getTaskServiceContext; optional in unit tests. */
  auth?: TaskAuthScope;
};
