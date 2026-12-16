// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import SpieleManagementHeaderMenu from "../SpieleManagementHeaderMenu";

it("keeps the week link direct and separates allocation review from match creation", () => {
  const props = { canManage: false, wochenplanerHref: "/week?team=123", activityCreateTrigger: <button>Create</button> };
  const { rerender } = render(<SpieleManagementHeaderMenu {...props} />);
  expect(screen.getByRole("link", { name: "Wochenplaner" })).toHaveAttribute("href", props.wochenplanerHref);
  expect(screen.queryByRole("link", { name: "Verschiebungsanfragen" })).toBeNull();
  rerender(<SpieleManagementHeaderMenu {...props} canReviewMoves />);
  expect(screen.getByRole("link", { name: "Verschiebungsanfragen" })).toHaveAttribute("href", "/dashboard/spielbetrieb/anfragen");
  expect(screen.queryByRole("button", { name: "Create" })).toBeNull();
  rerender(<SpieleManagementHeaderMenu {...props} canManage canReviewMoves />);
  expect(screen.getByRole("button", { name: "Create" })).toBeInTheDocument();
});
