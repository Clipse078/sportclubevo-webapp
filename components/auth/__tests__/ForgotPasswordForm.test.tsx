// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import ForgotPasswordForm from "../ForgotPasswordForm";

afterEach(() => { vi.unstubAllGlobals(); });

it("recovers from a failed request and allows an address correction", async () => {
  const user = userEvent.setup();
  const request = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce({ ok: true });
  vi.stubGlobal("fetch", request);
  render(<ForgotPasswordForm />);
  await user.type(screen.getByLabelText("E-Mail-Adresse"), "local@example.test");
  const send = screen.getByRole("button", { name: "Link senden" });
  await user.click(send);
  expect(await screen.findByRole("alert")).toBeVisible();
  await user.click(send);
  expect(await screen.findByRole("status")).toHaveTextContent("Falls ein Konto");
  await user.click(screen.getByRole("button", { name: "Andere Adresse verwenden" }));
  expect(screen.getByLabelText("E-Mail-Adresse")).toHaveValue("local@example.test");
  expect(request).toHaveBeenCalledTimes(2);
});
