import { corsHeaders } from "./cors.ts";
import type { ErrorCodeValue } from "./errors.ts";

export function generateRequestId(): string {
  return `req_${crypto.randomUUID().replaceAll("-", "").slice(0, 16)}`;
}

export function okResponse(requestId: string, data: unknown): Response {
  return new Response(
    JSON.stringify({ ok: true, data, requestId }),
    {
      status: 200,
      headers: { ...corsHeaders, "content-type": "application/json" },
    },
  );
}

export function errorResponse(
  requestId: string,
  httpStatus: number,
  code: ErrorCodeValue,
  message: string,
  details?: unknown,
): Response {
  const headers: Record<string, string> = {
    ...corsHeaders,
    "content-type": "application/json",
  };

  let retryAfter: number | undefined;
  if (
    code === "RATE_LIMITED" &&
    details &&
    typeof details === "object" &&
    "retryAfter" in details
  ) {
    retryAfter = (details as { retryAfter: number }).retryAfter;
    headers["Retry-After"] = String(retryAfter);
  }

  return new Response(
    JSON.stringify({
      ok: false,
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
      },
      requestId,
    }),
    { status: httpStatus, headers },
  );
}
