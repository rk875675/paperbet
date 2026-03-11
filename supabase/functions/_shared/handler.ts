import type { ZodType, SupabaseClient } from "./deps.ts";
import { corsResponse } from "./cors.ts";
import { AppError, ErrorCode } from "./errors.ts";
import { generateRequestId, okResponse, errorResponse } from "./response.ts";
import { checkIpRateLimit, checkUserRateLimit } from "./rate-limit.ts";
import type { RateCategory } from "./rate-limit.ts";
import { adminClient, getUserFromRequest } from "./supabase.ts";

const MAX_BODY_BYTES = 10_240; // 10 KB

// ---- public types --------------------------------------------------------

export type HandlerContext<T = unknown> = {
  body: T;
  user: { id: string };
  admin: SupabaseClient;
  requestId: string;
  req: Request;
};

export type HandlerConfig<T = unknown> = {
  method: "GET" | "POST";
  rateCategory: RateCategory;
  /** For wallet endpoints, identifies the sub-limit (e.g. "dailyClaim"). */
  walletEndpoint?: string;
  /** Zod strict schema — unknown keys are rejected automatically. */
  schema?: ZodType<T>;
  handler: (ctx: HandlerContext<T>) => Promise<unknown>;
};

// ---- builder -------------------------------------------------------------

export function createHandler<T>(config: HandlerConfig<T>) {
  return async (req: Request): Promise<Response> => {
    const requestId = generateRequestId();

    // CORS preflight
    if (req.method === "OPTIONS") return corsResponse();

    // Method gate
    if (req.method !== config.method) {
      return errorResponse(
        requestId,
        405,
        ErrorCode.INVALID_INPUT,
        `Expected ${config.method}`,
      );
    }

    try {
      // 1. IP rate limit (before auth — blocks unauthenticated floods)
      const ip =
        req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
        req.headers.get("cf-connecting-ip") ||
        "unknown";

      const ipCheck = await checkIpRateLimit(config.rateCategory, ip);
      if (!ipCheck.allowed) {
        return errorResponse(
          requestId,
          429,
          ErrorCode.RATE_LIMITED,
          `Too many requests. Retry after ${ipCheck.retryAfter} seconds.`,
          { retryAfter: ipCheck.retryAfter },
        );
      }

      // 2. Authentication
      const user = await getUserFromRequest(req);
      if (!user) {
        return errorResponse(
          requestId,
          401,
          ErrorCode.UNAUTHORIZED,
          "Invalid or missing token",
        );
      }

      // 3. User rate limit (+ wallet sub-limit if applicable)
      const userCheck = await checkUserRateLimit(
        config.rateCategory,
        user.id,
        config.walletEndpoint,
      );
      if (!userCheck.allowed) {
        return errorResponse(
          requestId,
          429,
          ErrorCode.RATE_LIMITED,
          `Too many requests. Retry after ${userCheck.retryAfter} seconds.`,
          { retryAfter: userCheck.retryAfter },
        );
      }

      // 4. Parse + validate input
      const input = await parseInput<T>(req, config);

      // 5. Execute business logic
      const data = await config.handler({
        body: input,
        user,
        admin: adminClient(),
        requestId,
        req,
      });

      return okResponse(requestId, data);
    } catch (err) {
      if (err instanceof AppError) {
        return errorResponse(
          requestId,
          err.httpStatus,
          err.code,
          err.message,
          err.details,
        );
      }
      console.error(`[${requestId}] Unhandled:`, err);
      return errorResponse(
        requestId,
        500,
        ErrorCode.INTERNAL,
        "Internal server error",
      );
    }
  };
}

// ---- input parsing -------------------------------------------------------

async function parseInput<T>(
  req: Request,
  config: HandlerConfig<T>,
): Promise<T> {
  if (config.method === "POST") {
    return parseJsonBody<T>(req, config.schema);
  }
  return parseQueryParams<T>(req, config.schema);
}

async function parseJsonBody<T>(
  req: Request,
  schema?: ZodType<T>,
): Promise<T> {
  const contentLength = parseInt(
    req.headers.get("content-length") || "0",
    10,
  );
  if (contentLength > MAX_BODY_BYTES) {
    throw AppError.invalidInput("Request body too large");
  }

  const raw = await req.text();
  if (raw.length > MAX_BODY_BYTES) {
    throw AppError.invalidInput("Request body too large");
  }

  if (!raw) {
    return validate(schema, {});
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw AppError.invalidInput("Invalid JSON body");
  }

  return validate(schema, parsed);
}

function parseQueryParams<T>(
  req: Request,
  schema?: ZodType<T>,
): T {
  const url = new URL(req.url);
  const params = Object.fromEntries(url.searchParams.entries());
  return validate(schema, params);
}

function validate<T>(schema: ZodType<T> | undefined, data: unknown): T {
  if (!schema) return data as T;

  const result = schema.safeParse(data);
  if (!result.success) {
    throw AppError.invalidInput("Validation failed", result.error.issues);
  }
  return result.data;
}
