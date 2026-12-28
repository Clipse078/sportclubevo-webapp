import { describe, expect, it } from "vitest";
import { verifiedRuntimeUrl } from "../verified-runtime-url";

const base = "postgresql://user:p%40ss%23%2B@db.example.test:5432/club";
describe("runtime TLS compatibility", () => {
  it.each(["prefer", "require", "verify-ca", "%72equire"])("pins %s without rewriting credentials or options", mode => {
    const suffix = "&options=-c%20search_path%3Dpublic&channel_binding=require#keep";
    expect(verifiedRuntimeUrl(base+"?sslmode="+mode+suffix)).toBe(base+"?sslmode=verify-full"+suffix);
  });
  it.each(["", "?sslmode=verify-full", "?sslmode=disable", "?uselibpqcompat=true&sslmode=require", "?options=sslmode%3Drequire"])("keeps explicit policy %s", suffix => {
    expect(verifiedRuntimeUrl(base+suffix)).toBe(base+suffix);
  });
  it("covers duplicate modes and encoded names", () => {
    expect(verifiedRuntimeUrl(base+"?sslmode=prefer&ssl%6dode=require")).toBe(base+"?sslmode=verify-full&sslmode=verify-full");
  });
});
