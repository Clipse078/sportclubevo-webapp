/**
 * @vitest-environment jsdom
 */

import "@testing-library/jest-dom/vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import TeamCockpitNav, {
  buildTeamBasePath,
  isTabActive,
} from "@/components/admin/teams/TeamCockpitNav";

const TEAM_ID = "team-1";
const BASE_PATH = buildTeamBasePath(TEAM_ID);

const push = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: vi.fn(),
  useSearchParams: vi.fn(() => new URLSearchParams()),
  useRouter: vi.fn(() => ({ push })),
}));

import { usePathname } from "next/navigation";

const mockedUsePathname = vi.mocked(usePathname);

beforeEach(() => {
  vi.clearAllMocks();
});

describe("TEAM-COCKPIT-PREMIUM-01D — TeamCockpitNav active state", () => {
  it("shows the selected mobile section and respects management permissions", () => {
    mockedUsePathname.mockReturnValue(BASE_PATH + "/kader");
    render(<TeamCockpitNav teamId={TEAM_ID} canManage={false} canDelete={false} />);
    const picker = screen.getByRole("combobox", { name: "Teambereich" });
    expect(picker).toHaveValue("kader");
    expect(screen.queryByRole("option", { name: "Administration" })).toBeNull();
    expect(screen.getByRole("option", { name: "Kader & Staff" })).toBeDefined();
    expect(screen.queryByRole("option", { name: "Staff" })).toBeNull();
    fireEvent.change(picker, { target: { value: "programm" } });
    expect(push).toHaveBeenCalledWith(BASE_PATH + "/programm");
  });

  it("marks Übersicht active only on the exact team root path", () => {
    mockedUsePathname.mockReturnValue(BASE_PATH);
    render(<TeamCockpitNav teamId={TEAM_ID} canManage canDelete />);

    const uebersicht = screen.getByTestId("team-cockpit-nav-uebersicht");
    expect(uebersicht).toHaveAttribute("aria-selected", "true");
    expect(screen.getByTestId("team-cockpit-nav-programm")).toHaveAttribute(
      "aria-selected",
      "false",
    );
  });

  it("does not mark Übersicht active on nested routes", () => {
    mockedUsePathname.mockReturnValue(`${BASE_PATH}/kader`);
    render(<TeamCockpitNav teamId={TEAM_ID} canManage canDelete />);

    expect(screen.getByTestId("team-cockpit-nav-uebersicht")).toHaveAttribute(
      "aria-selected",
      "false",
    );
    expect(screen.getByTestId("team-cockpit-nav-kader")).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  it("marks each primary route active on its own path", () => {
    const routes = [
      { key: "programm", path: "/programm", label: "Programm" },
      { key: "resultate", path: "/resultate", label: "Resultate" },
      { key: "rangliste", path: "/rangliste", label: "Rangliste" },
      { key: "kader", path: "/trainerteam", label: "Kader & Staff" },
      { key: "dokumente", path: "/dokumente", label: "Dokumente" },
      { key: "administration", path: "/administration", label: "Administration" },
    ];

    for (const route of routes) {
      mockedUsePathname.mockReturnValue(`${BASE_PATH}${route.path}`);
      const { unmount } = render(
        <TeamCockpitNav teamId={TEAM_ID} canManage canDelete />,
      );

      expect(screen.getByTestId(`team-cockpit-nav-${route.key}`)).toHaveAttribute(
        "aria-selected",
        "true",
      );
      expect(screen.getByTestId("team-cockpit-nav-uebersicht")).toHaveAttribute(
        "aria-selected",
        "false",
      );
      unmount();
    }
  });

  it("hides Administration when user lacks manage/delete permissions", () => {
    mockedUsePathname.mockReturnValue(BASE_PATH);
    render(<TeamCockpitNav teamId={TEAM_ID} canManage={false} canDelete={false} />);

    expect(
      screen.queryByTestId("team-cockpit-nav-administration"),
    ).not.toBeInTheDocument();
  });

  it("omits restricted attendance and participation from the mobile picker and overflow menu", () => {
    mockedUsePathname.mockReturnValue(BASE_PATH);
    render(<TeamCockpitNav teamId={TEAM_ID} canManage={false} canDelete showAttendance={false} />);
    expect(screen.queryByRole("option", { name: "Anwesenheit" })).not.toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Teilnahmen" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("team-cockpit-nav-mehr"));
    expect(screen.queryByTestId("team-cockpit-nav-anwesenheit")).not.toBeInTheDocument();
    expect(screen.queryByTestId("team-cockpit-nav-teilnahmen")).not.toBeInTheDocument();
  });

  it("exposes operational routes under Mehr", () => {
    mockedUsePathname.mockReturnValue(`${BASE_PATH}/anwesenheit`);
    render(<TeamCockpitNav teamId={TEAM_ID} canManage canDelete />);

    const menu = screen.getByTestId("team-cockpit-nav-mehr");
    expect(menu).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(menu);
    expect(menu).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByTestId("team-cockpit-nav-anwesenheit")).toHaveTextContent(
      "Anwesenheit",
    );
    expect(screen.getByTestId("team-cockpit-nav-teilnahmen")).toHaveTextContent(
      "Teilnahmen",
    );
  });

  it("V. exposes Dokumente in primary navigation", () => {
    mockedUsePathname.mockReturnValue(BASE_PATH);
    render(<TeamCockpitNav teamId={TEAM_ID} canManage canDelete />);

    expect(screen.getByTestId("team-cockpit-nav-dokumente")).toHaveTextContent(
      "Dokumente",
    );
  });

  it("W. marks Dokumente active on its own path", () => {
    mockedUsePathname.mockReturnValue(`${BASE_PATH}/dokumente`);
    render(<TeamCockpitNav teamId={TEAM_ID} canManage canDelete />);

    expect(screen.getByTestId("team-cockpit-nav-dokumente")).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(screen.getByTestId("team-cockpit-nav-uebersicht")).toHaveAttribute(
      "aria-selected",
      "false",
    );
  });
});

describe("isTabActive helper", () => {
  it("treats trailing slash on overview as active", () => {
    expect(
      isTabActive(`${BASE_PATH}/`, BASE_PATH, {
        key: "uebersicht",
        label: "Übersicht",
        href: "",
        exact: true,
      }),
    ).toBe(true);
  });

  it("does not treat nested paths as overview", () => {
    expect(
      isTabActive(`${BASE_PATH}/spiele`, BASE_PATH, {
        key: "uebersicht",
        label: "Übersicht",
        href: "",
        exact: true,
      }),
    ).toBe(false);
  });
});

describe("team Material navigation is opt-in to existing permission", () => {
  it("keeps Material absent for the default cockpit viewer", () => {
    mockedUsePathname.mockReturnValue(BASE_PATH);
    render(<TeamCockpitNav teamId={TEAM_ID} canManage canDelete />);
    expect(screen.queryByRole("option", { name: "Material" })).toBeNull();
  });
  it("selects the dedicated Material route for explicitly authorized users", () => {
    mockedUsePathname.mockReturnValue(BASE_PATH + "/material");
    render(<TeamCockpitNav teamId={TEAM_ID} canManage={false} canDelete={false} showMaterial />);
    expect(screen.getByRole("combobox", { name: "Teambereich" })).toHaveValue("material");
    expect(screen.getByTestId("team-cockpit-nav-material")).toHaveAttribute("aria-selected", "true");
  });
});
