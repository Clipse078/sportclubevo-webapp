// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import TaskOrgVisibilityFields from "../TaskOrgVisibilityFields";

afterEach(cleanup);
const options = ["west", "east"].map(id => ({ id, label: id, parentId: null, level: 0 }));

it("preserves exactly one grant field before and after loading and switching scopes", async () => {
  const { container } = render(<form>
    <TaskOrgVisibilityFields orgUnitOptions={options} defaultVisibilityScope="ORG_UNIT"
      defaultOrgUnitGrantIds={["west", "east"]} defaultViewerUserGrantIds={["assigned"]} />
  </form>);
  const values = (name: string) => new FormData(container.querySelector("form")!).getAll(name);
  const scope = screen.getByTestId("task-visibility-select");
  expect(values("orgUnitGrantIds")).toEqual(["west,east"]);
  expect(values("viewerUserGrantIds")).toEqual([""]);
  await screen.findByTestId("task-org-unit-multi-picker");
  expect(values("orgUnitGrantIds")).toEqual(["west,east"]);
  fireEvent.change(scope, { target: { value: "CLUB" } });
  expect(values("orgUnitGrantIds")).toEqual([""]);
  fireEvent.change(scope, { target: { value: "ASSIGNEES_ONLY" } });
  expect(values("orgUnitGrantIds")).toEqual([""]);
  expect(values("viewerUserGrantIds")).toEqual(["assigned"]);
  fireEvent.change(scope, { target: { value: "ORG_UNIT" } });
  expect(values("orgUnitGrantIds")).toEqual(["west,east"]);
  expect(values("viewerUserGrantIds")).toEqual([""]);
});
