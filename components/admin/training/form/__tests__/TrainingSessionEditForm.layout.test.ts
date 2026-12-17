import { readFileSync } from "node:fs";
import { join } from "node:path";
import { TRAINING_SESSION_EDIT_DATE_INPUT_CLASS, TRAINING_SESSION_EDIT_DATETIME_GRID_CLASS } from "../training-form-layout";
import { describe, expect, it } from "vitest";

describe("TrainingSessionEditForm — date/time layout contract (UX-03R1)", () => {
  const formPath = join(process.cwd(), "components/admin/training/TrainingSessionEditForm.tsx");

  it("uses shared datetime grid with minimum date width and compact time columns", () => {
    const source = readFileSync(formPath, "utf8");
    expect(source).toContain("TRAINING_SESSION_EDIT_DATETIME_GRID_CLASS");
    expect(source).toContain("TRAINING_SESSION_EDIT_DATE_INPUT_CLASS");
    expect(source).toContain("training-session-edit-datetime-fields");
    expect(TRAINING_SESSION_EDIT_DATE_INPUT_CLASS).toContain("min-w-[10.5rem]");
    expect(TRAINING_SESSION_EDIT_DATETIME_GRID_CLASS).toContain("minmax(10.5rem,");
  });
});
