// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SignatureLogoUpload } from "../SignatureLogoUpload";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

function setup(disabled = false, imageCount = 0) {
  const onInsert = vi.fn(() => true);
  const onPending = vi.fn();
  const post = vi.fn();
  vi.stubGlobal("fetch", post);
  const { container } = render(
    <SignatureLogoUpload disabled={disabled} imageCount={imageCount} onPending={onPending} onInsert={onInsert} />,
  );
  const drop = (...files: File[]) => fireEvent.drop(screen.getByRole("button"), { dataTransfer: { files } });
  return { drop, onInsert, onPending, post, input: container.querySelector("input")! };
}
const logo = new File(["example"], "Club.png", { type: "image/png" });

describe("SignatureLogoUpload", () => {
  it("lets a user cancel a drop without uploading", async () => {
    const { drop, onPending, post } = setup();
    drop(logo);
    expect(screen.getByRole("textbox")).toHaveValue("Club");
    await userEvent.keyboard("{Escape}");
    expect(onPending.mock.calls).toEqual([[true], [false]]);
    expect(post).not.toHaveBeenCalled();
  });

  it("rejects multiple, empty, oversized and unsupported files locally", () => {
    const { drop, onPending, post } = setup();
    for (const files of [[logo, logo], [new File([], "empty.png")], [new File([new Uint8Array(524289)], "big.jpg")], [new File(["x"], "bad.svg")]]) {
      drop(...files);
      expect(screen.getByRole("alert")).toBeTruthy();
    }
    expect(onPending).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
  });

  it.each([[true, 0], [false, 2]] as const)("guards disabled and full signatures", (disabled, count) => {
    const { drop, input, onPending } = setup(disabled, count);
    drop(logo);
    expect(input).toBeDisabled();
    expect(onPending).not.toHaveBeenCalled();
  });

  it("preserves the description on failure and inserts once after retry", async () => {
    const user = userEvent.setup();
    const { input, onPending, onInsert, post } = setup();
    post.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({
      ok: true, json: async () => ({ attachmentId: "a", cidKey: "cid" }),
    });
    await user.upload(input, logo);
    const text = screen.getByRole("textbox");
    await user.clear(text);
    expect(screen.getByRole("button", { name: "Logo einfügen" })).toBeDisabled();
    await user.type(text, "FC Muster{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("erneut");
    expect(onInsert).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Logo einfügen" }));
    expect(post).toHaveBeenCalledTimes(2);
    expect(onInsert).toHaveBeenCalledExactlyOnceWith({ attachmentId: "a", cidKey: "cid", altText: "FC Muster" });
    expect(onPending).toHaveBeenLastCalledWith(false);
  });
});
