/** @vitest-environment jsdom */
import "@testing-library/jest-dom/vitest";
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ProfilePhoto } from "../ProfilePhoto";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function setup() {
  const send = vi.fn();
  vi.stubGlobal("fetch", send);
  const { container } = render(
    <ProfilePhoto name="Alex Meyer" initials="AM" club="Club" personId="p1" initialUrl={null} />,
  );
  const avatar = screen.getByRole("button", { name: "Profilfoto auswählen" });
  const input = container.querySelector<HTMLInputElement>('input[type="file"]')!;
  return { send, avatar, input };
}

it("rejects multiple, unsupported and oversized files before uploading", () => {
  const { send, avatar, input } = setup();
  const pdf = new File(["test"], "test.pdf", { type: "application/pdf" });
  fireEvent.drop(avatar, { dataTransfer: { files: [pdf, pdf] } });
  expect(screen.getByRole("alert")).toHaveTextContent("genau ein");
  fireEvent.change(input, { target: { files: [pdf] } });
  expect(screen.getByRole("alert")).toHaveTextContent("JPG");
  const huge = new File([new Uint8Array(4194305)], "test.png", { type: "image/png" });
  fireEvent.drop(avatar, { dataTransfer: { files: [huge] } });
  expect(screen.getByRole("alert")).toHaveTextContent("4 MB");
  expect(send).not.toHaveBeenCalled();
});

it("previews both input methods locally and retains the crop for retry", async () => {
  const { send, avatar, input } = setup();
  const file = new File(["photo"], "test.png", { type: "image/png" });
  const release = vi.fn();
  vi.stubGlobal("URL", { createObjectURL: () => "blob:preview", revokeObjectURL: release });
  vi.stubGlobal("Image", class {
    naturalWidth = 800;
    naturalHeight = 400;
    decode = async () => {};
  });
  const draw = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    drawImage: draw, clearRect: vi.fn(),
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(callback => callback(file));
  fireEvent.change(input, { target: { files: [file] } });
  fireEvent.click(await screen.findByText("Abbrechen"));
  expect(send).not.toHaveBeenCalled();
  fireEvent.drop(avatar, { dataTransfer: { files: [file] } });
  const zoom = await screen.findByRole("slider", { name: /Zoom/ });
  fireEvent.change(zoom, { target: { value: "200" } });
  expect(draw).toHaveBeenLastCalledWith(expect.anything(), 300, 100, 200, 200, 0, 0, 640, 640);
  expect(release).toHaveBeenCalledTimes(2);
  send.mockResolvedValue({ ok: false, json: async () => ({ error: "Fehler" }) });
  fireEvent.click(screen.getByText("Foto speichern"));
  expect(await screen.findByRole("alert")).toHaveTextContent("Fehler");
  expect(zoom).toHaveValue("200");
  expect(send).toHaveBeenCalledWith("/api/account/profile-image", expect.objectContaining({
    method: "POST", headers: { "X-Profile-Person": "p1" }, body: expect.any(FormData),
  }));
});
