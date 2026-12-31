/**
 * @vitest-environment jsdom
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import ClubMeldungReporterForm from "@/components/admin/club-meldungen/ClubMeldungReporterForm";

const push = vi.fn();
const refresh = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh }),
}));

describe("ClubMeldungReporterForm", () => {
  beforeEach(() => {
    sessionStorage.clear();
    push.mockReset();
    refresh.mockReset();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo) => {
        const url = String(input);
        if (url.includes("/meldungen/attachments")) {
          return new Response(
            JSON.stringify({
              attachment: {
                attachmentId: "att-1",
                filename: "proof.jpg",
                contentType: "image/jpeg",
                size: 10,
              },
            }),
            { status: 201 },
          );
        }
        if (url.endsWith("/meldungen")) {
          return new Response(
            JSON.stringify({ meldung: { id: "meldung-1" }, created: true }),
            { status: 201 },
          );
        }
        return new Response(JSON.stringify({}), { status: 404 });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("retains draft fields in sessionStorage", async () => {
    render(<ClubMeldungReporterForm tenantSlug="fc-demo" tenantId="tenant-a" actorUserId="user-a" />);
    fireEvent.change(screen.getByLabelText("Betreff"), { target: { value: "Heizung" } });
    fireEvent.change(screen.getByLabelText("Beschreibung"), { target: { value: "Kalt" } });
    await waitFor(() => {
      const raw = sessionStorage.getItem('meldung-draft-v2:["tenant-a","user-a"]');
      expect(raw).toBeTruthy();
      expect(raw).toContain("Heizung");
    });
  });

  it("restores only the authenticated user and tenant draft, not legacy unowned data", async () => {
    const scope = (tenant: string, actor: string) => `meldung-draft-v2:${JSON.stringify([tenant, actor])}`;
    sessionStorage.setItem("meldung-draft-fc-demo", JSON.stringify({ subject: "legacy private" }));
    sessionStorage.setItem(scope("tenant-a", "user-a"), JSON.stringify({ subject: "A draft", description: "A detail" }));
    const { rerender } = render(<ClubMeldungReporterForm tenantSlug="fc-demo" tenantId="tenant-a" actorUserId="user-a" />);
    expect(await screen.findByLabelText("Betreff")).toHaveValue("A draft");
    expect(screen.getByLabelText("Beschreibung")).toHaveValue("A detail");
    rerender(<ClubMeldungReporterForm tenantSlug="fc-demo" tenantId="tenant-a" actorUserId="user-b" />);
    expect(await screen.findByLabelText("Betreff")).toHaveValue("");
    fireEvent.change(screen.getByLabelText("Betreff"), { target: { value: "B draft" } });
    rerender(<ClubMeldungReporterForm tenantSlug="fc-other" tenantId="tenant-b" actorUserId="user-b" />);
    expect(await screen.findByLabelText("Betreff")).toHaveValue("");
    rerender(<ClubMeldungReporterForm tenantSlug="fc-demo" tenantId="tenant-a" actorUserId="user-a" />);
    expect(await screen.findByLabelText("Betreff")).toHaveValue("A draft");
    expect(JSON.parse(sessionStorage.getItem(scope("tenant-a", "user-b")) ?? "{}").subject).toBe("B draft");
  });

  it("retries the same scoped idempotency key and clears only the submitted draft", async () => {
    const keys: string[] = [];
    const fetcher = vi.fn(async (_input: RequestInfo, options?: RequestInit) => {
      keys.push(new Headers(options?.headers).get("Idempotency-Key") ?? "");
      return keys.length === 1
        ? new Response(JSON.stringify({ error: "Retry" }), { status: 503 })
        : new Response(JSON.stringify({ meldung: { id: "meldung-1" }, created: true }), { status: 201 });
    });
    vi.stubGlobal("fetch", fetcher);
    const otherKey = 'meldung-draft-v2:["tenant-b","user-a"]';
    sessionStorage.setItem(otherKey, JSON.stringify({ subject: "unrelated" }));
    render(<ClubMeldungReporterForm tenantSlug="fc-demo" tenantId="tenant-a" actorUserId="user-a" />);
    fireEvent.change(await screen.findByLabelText("Betreff"), { target: { value: "Foto" } });
    fireEvent.change(screen.getByLabelText("Beschreibung"), { target: { value: "Test" } });
    fireEvent.click(screen.getByRole("button", { name: "Anliegen melden" }));
    await screen.findByRole("alert");
    await waitFor(() => expect(screen.getByRole("button", { name: "Anliegen melden" })).not.toBeDisabled());
    fireEvent.click(screen.getByRole("button", { name: "Anliegen melden" }));
    await waitFor(() => expect(push).toHaveBeenCalled());
    expect(keys).toHaveLength(2);
    expect(keys[0]).not.toBe("");
    expect(keys[1]).toBe(keys[0]);
    expect(sessionStorage.getItem('meldung-draft-v2:["tenant-a","user-a"]')).toBeNull();
    expect(sessionStorage.getItem(otherKey)).toContain("unrelated");
  });

  it("does not navigate to a previous tenant after the reporter scope changes", async () => {
    const requests: Array<{ signal: AbortSignal; resolve(response: Response): void }> = [];
    vi.stubGlobal("fetch", vi.fn((_input: RequestInfo, options?: RequestInit) => new Promise<Response>(resolve => {
      if (!options?.signal) throw Error("Expected cancellable submission");
      requests.push({ signal: options.signal, resolve });
    })));
    const { rerender } = render(<ClubMeldungReporterForm tenantSlug="fc-demo" tenantId="tenant-a" actorUserId="user-a" />);
    fireEvent.change(await screen.findByLabelText("Betreff"), { target: { value: "Foto" } });
    fireEvent.change(screen.getByLabelText("Beschreibung"), { target: { value: "Test" } });
    fireEvent.click(screen.getByRole("button", { name: "Anliegen melden" }));
    await waitFor(() => expect(requests).toHaveLength(1));
    rerender(<ClubMeldungReporterForm tenantSlug="fc-other" tenantId="tenant-b" actorUserId="user-a" />);
    expect(requests[0].signal.aborted).toBe(true);
    await act(async () => requests[0].resolve(new Response(JSON.stringify({ meldung: { id: "old-meldung" }, created: true }), { status: 201 })));
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Betreff")).toHaveValue("");
    expect(sessionStorage.getItem('meldung-draft-v2:["tenant-a","user-a"]')).toContain("idempotencyKey");
  });

  it("blocks submit while attachment upload is in progress", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        () =>
          new Promise(() => {
            /* never resolves */
          }),
      ) as typeof fetch,
    );
    render(<ClubMeldungReporterForm tenantSlug="fc-demo" tenantId="tenant-a" actorUserId="user-a" />);
    fireEvent.change(screen.getByLabelText("Betreff"), { target: { value: "Foto" } });
    fireEvent.change(screen.getByLabelText("Beschreibung"), { target: { value: "Test" } });
    const fileInput = screen.getByLabelText("Dateien auswählen");
    const file = new File(["x"], "proof.jpg", { type: "image/jpeg" });
    fireEvent.change(fileInput, { target: { files: [file] } });
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Anliegen melden" })).toBeDisabled();
    });
  });
});