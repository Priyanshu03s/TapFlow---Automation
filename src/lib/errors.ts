/**
 * Domain, validation, or authorization error safe to surface directly to end users from Server Actions.
 */
export class UserFacingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserFacingError";
  }
}

/**
 * Inspects an error and its wrapped `cause` chain (such as DrizzleQueryError)
 * for a Postgres unique constraint violation (`23505` or matching constraint name).
 */
export function isUniqueConstraintViolation(error: unknown, constraintName?: string): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 5 && current && typeof current === "object"; depth++) {
    const candidate = current as {
      code?: unknown;
      constraint?: unknown;
      constraint_name?: unknown;
      message?: unknown;
      cause?: unknown;
    };

    const rawConstraint =
      typeof candidate.constraint === "string"
        ? candidate.constraint
        : typeof candidate.constraint_name === "string"
          ? candidate.constraint_name
          : undefined;

    if (constraintName && rawConstraint && rawConstraint !== constraintName) {
      return false;
    }

    if (candidate.code === "23505") {
      return true;
    }

    if (
      constraintName &&
      (rawConstraint === constraintName ||
        (typeof candidate.message === "string" && candidate.message.includes(constraintName)))
    ) {
      return true;
    }

    current = candidate.cause;
  }
  return false;
}
