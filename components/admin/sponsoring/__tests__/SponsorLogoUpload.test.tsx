// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SponsorLogoUpload } from "../SponsorLogoUpload";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
const props = { organisationId: "sponsor-1", name: "Example", logoUrl: null };

afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("SponsorLogoUpload", () => {
  it("submits a dropped image and refreshes the persisted sponsor details", async () => {
    const send = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", send);
    render(<SponsorLogoUpload {...props} canManage />);
    const zone = screen.getByText(/Logo hier ablegen/).parentElement?.parentElement;
    if (!zone) throw new Error("Logo drop zone missing");
    const file = new File(["test"], "logo.png", { type: "image/png" });
    fireEvent.drop(zone, { dataTransfer: { files: [file] } });
    await waitFor(() => expect(refresh).toHaveBeenCalledOnce());
    const [url, request] = send.mock.calls[0];
    expect(url).toBe("/api/sponsoring/organisations/sponsor-1/logo");
    expect(request.method).toBe("POST");
    expect(request.body.get("file")).toEqual(file);
  });

  it("renders a replacement control only for a manager", () => {
    const { rerender } = render(<SponsorLogoUpload {...props} logoUrl="https://example.test/logo.png" canManage={false} />);
    expect(screen.getByRole("img", { name: "Logo Example" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Logo ersetzen" })).toBeNull();
    rerender(<SponsorLogoUpload {...props} logoUrl="https://example.test/logo.png" canManage />);
    expect(screen.getByRole("button", { name: "Logo ersetzen" })).toBeTruthy();
  });
});
