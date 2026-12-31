/**
 * @vitest-environment jsdom
 */

/**
 * @vitest-environment jsdom
 */
import { render, screen } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { usePathname } from "next/navigation";
import RolesAdminTabs from "../RolesAdminTabs";

const push = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: vi.fn(() => "/dashboard/administration/roles"),
  useSearchParams: vi.fn(() => new URLSearchParams()),
  useRouter: vi.fn(() => ({ push })),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe("RolesAdminTabs — SceContextTabs", () => {
  it("uses route hrefs for deep links", () => {
    render(<RolesAdminTabs />);
    expect(screen.getByTestId("roles-admin-tabs-assignments")).toHaveAttribute(
      "href",
      "/dashboard/administration/roles/assignments",
    );
  });

  it("omits aria-controls on URL-owned tabs (no co-located tabpanel)", () => {
    render(<RolesAdminTabs />);
    for (const key of ["roles", "assignments", "effective-access"] as const) {
      expect(screen.getByTestId(`roles-admin-tabs-${key}`)).not.toHaveAttribute("aria-controls");
    }
  });

  it("hides person-specific diagnostics for role inspection alone", () => {
    render(<RolesAdminTabs canAssign={false} canSeeMembers={false} />);
    expect(screen.getByTestId("roles-admin-tabs-roles")).toBeInTheDocument();
    expect(screen.queryByTestId("roles-admin-tabs-assignments")).toBeNull();
    expect(screen.queryByTestId("roles-admin-tabs-effective-access")).toBeNull();
  });

  it("permits identity inspection without exposing assignment actions", () => {
    render(<RolesAdminTabs canAssign={false} canSeeMembers />);
    expect(screen.getByTestId("roles-admin-tabs-effective-access")).toBeInTheDocument();
    expect(screen.queryByTestId("roles-admin-tabs-assignments")).toBeNull();
  });

  it("marks roles tab active on role detail sub-routes", () => {
    vi.mocked(usePathname).mockReturnValue(
      "/dashboard/administration/roles/role-id-1",
    );
    render(<RolesAdminTabs />);
    expect(screen.getByTestId("roles-admin-tabs-roles")).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });
});
