/** Never disclose private errors, session IDs or policy details in error responses. */
export function mobileReadResponse(body: unknown, status = 200): Response {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store, max-age=0", Vary: "Cookie", "X-Content-Type-Options": "nosniff" },
  });
}

export function mobileReadRequestError(request: Request): Response | null {
  if (new URL(request.url).search) return mobileReadResponse({ error: "INVALID_REQUEST" }, 400);
  if (request.headers.get("sec-fetch-site") === "cross-site") return mobileReadResponse({ error: "FORBIDDEN" }, 403);
  return null;
}
