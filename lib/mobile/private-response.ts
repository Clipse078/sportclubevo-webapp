export function mobileJson(body: unknown, status: number) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store, max-age=0", Vary: "Cookie", "X-Content-Type-Options": "nosniff" },
  });
}
export function rejectedMobileRead(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return mobileJson({ error: "FORBIDDEN" }, 403);
  if (new URL(request.url).search) return mobileJson({ error: "INVALID_REQUEST" }, 400);
  return null;
}
