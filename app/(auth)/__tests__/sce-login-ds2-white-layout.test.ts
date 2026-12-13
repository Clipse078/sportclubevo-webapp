import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function read(rel: string): string {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

describe("SCE login DS2 white-first auth shell", () => {
  it("scopes white edition tokens to auth layout only", () => {
    const layout = read("app/(auth)/layout.tsx");
    expect(layout).toContain('data-sce-theme');
    expect(layout).toContain("sce-theme-white");
    expect(layout).not.toContain("isSceWhiteEditionEnabled");
  });

  it("uses the same shell throughout sign-in and recovery", () => {
    for (const form of ["LoginForm", "ForgotPasswordForm", "ResetPasswordForm"]) {
      expect(read("components/auth/" + form + ".tsx")).toContain("<AuthShell>");
    }
  });

  it("uses white-background wordmark on login", () => {
    const login = read("components/auth/AuthShell.tsx");
    expect(login).toContain("sportclubevo_logo.png");
    expect(login).toContain("Powered by");
    expect(login).toContain('alt="Tulip Digital"');
    expect(login).toContain("/images/branding/tulip-digital-logo-copper-black-tulip.png");
    expect(login).not.toContain("sportclubevo_logo_alt.png");
  });

  it("uses benefit-led German product messaging on login", () => {
    const login = read("components/auth/AuthShell.tsx");
    expect(login).toContain("Dein Verein.");
    expect(login).toContain("Gemeinsam organisiert.");
    expect(login).toContain("koordiniere Aufgaben");
    expect(login).not.toContain("Betriebssystem");
  });

  it("pins warm canvas on auth layout and login shell", () => {
    const layout = read("app/(auth)/layout.tsx");
    expect(layout).toContain("sce-auth-canvas");
    const login = read("components/auth/AuthShell.tsx");
    expect(login).toContain("sce-login");
  });
});
