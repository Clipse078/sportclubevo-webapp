import { AsyncLocalStorage } from "node:async_hooks";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { config, proxy } from "../../../proxy";

describe("admin path forwarding", () => {
  beforeAll(() => { vi.stubGlobal("AsyncLocalStorage", AsyncLocalStorage); });
  afterAll(() => { vi.unstubAllGlobals(); });

  it.each(["/dashboard/admin", "/dashboard/admin/", "/dashboard/admin/users?tab=roles"])(
    "forwards the actual admin pathname for %s",
    async (url) => {
      const { unstable_doesMiddlewareMatch } = await import("next/experimental/testing/server");
      expect(unstable_doesMiddlewareMatch({ config, url })).toBe(true);
      const request = new NextRequest(new URL(url, "https://club.example"), {
        headers: { "x-sce-pathname": "/untrusted" },
      });
      expect(proxy(request).headers.get("x-middleware-request-x-sce-pathname"))
        .toBe(request.nextUrl.pathname);
    },
  );

  it.each([
    "/dashboard", "/dashboard/administrator", "/vereinsleitung/meetings",
    "/vereinsleitung/meetings/board?_rsc=1", "/api/meetings", "/login",
    "/_next/static/chunks/app.js", "/images/branding/sce-chalk-play.svg",
  ])("skips the extra server hop for %s", async (url) => {
    const { unstable_doesMiddlewareMatch } = await import("next/experimental/testing/server");
    expect(unstable_doesMiddlewareMatch({ config, url })).toBe(false);
  });
});
