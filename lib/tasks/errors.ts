export class TaskNotFoundError extends Error {
  constructor(taskId?: string) {
    super(taskId ? `Task not found: ${taskId}` : "Task not found");
    this.name = "TaskNotFoundError";
  }
}

export class TaskForbiddenError extends Error {
  constructor(message = "Not authorized for this task") {
    super(message);
    this.name = "TaskForbiddenError";
  }
}

export class TaskValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TaskValidationError";
  }
}

export class TaskStatusConflictError extends TaskValidationError {
  constructor() {
    super("Der Aufgabenstatus wurde inzwischen geändert. Bitte den aktuellen Stand prüfen.");
    this.name = "TaskStatusConflictError";
  }
}

export class ParentHasOpenSubtasksError extends TaskValidationError {
  constructor() {
    super(
      "Parent task cannot be completed while subtasks remain open or in progress",
    );
    this.name = "ParentHasOpenSubtasksError";
  }
}

export class ParentHasSubtasksForDeleteError extends TaskValidationError {
  constructor() {
    super(
      "Übergeordnete Aufgabe kann nicht gelöscht werden, solange Unteraufgaben bestehen.",
    );
    this.name = "ParentHasSubtasksForDeleteError";
  }
}
