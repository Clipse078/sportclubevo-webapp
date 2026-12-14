import { describe, expect, it } from "vitest";
import { previewPoolOptions } from "../preview-pool-options";

describe("isolated connection pool trial", () => {
  it("applies only to an opted-in Preview", () => {
    expect(previewPoolOptions("preview", "five")).toEqual({ max: 5 });
  });

  it.each(["production", "development", "test", undefined])("preserves defaults for %s", (env) => {
    expect(previewPoolOptions(env, "five")).toEqual({});
  });

  it.each([undefined, "", "5", "FIVE"])("requires the exact trial flag (%s)", (flag) => {
    expect(previewPoolOptions("preview", flag)).toEqual({});
  });
});
