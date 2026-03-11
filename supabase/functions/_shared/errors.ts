export const ErrorCode = {
  INVALID_INPUT: "INVALID_INPUT",
  UNAUTHORIZED: "UNAUTHORIZED",
  FORBIDDEN: "FORBIDDEN",
  NOT_FOUND: "NOT_FOUND",
  RATE_LIMITED: "RATE_LIMITED",
  CONFLICT: "CONFLICT",
  QUOTA_EXCEEDED: "QUOTA_EXCEEDED",
  INTERNAL: "INTERNAL",
} as const;

export type ErrorCodeValue = (typeof ErrorCode)[keyof typeof ErrorCode];

export class AppError extends Error {
  constructor(
    public readonly code: ErrorCodeValue,
    public readonly httpStatus: number,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }

  static invalidInput(message: string, details?: unknown) {
    return new AppError(ErrorCode.INVALID_INPUT, 400, message, details);
  }

  static unauthorized(message = "Invalid or missing token") {
    return new AppError(ErrorCode.UNAUTHORIZED, 401, message);
  }

  static forbidden(message = "Access denied") {
    return new AppError(ErrorCode.FORBIDDEN, 403, message);
  }

  static notFound(message = "Resource not found") {
    return new AppError(ErrorCode.NOT_FOUND, 404, message);
  }

  static rateLimited(retryAfter: number) {
    return new AppError(
      ErrorCode.RATE_LIMITED,
      429,
      `Too many requests. Retry after ${retryAfter} seconds.`,
      { retryAfter },
    );
  }

  static conflict(message: string) {
    return new AppError(ErrorCode.CONFLICT, 409, message);
  }

  static quotaExceeded() {
    return new AppError(
      ErrorCode.QUOTA_EXCEEDED,
      503,
      "Odds data temporarily unavailable. Try again later.",
    );
  }

  static internal(message = "Internal server error") {
    return new AppError(ErrorCode.INTERNAL, 500, message);
  }
}
