// Drizzle wraps the driver's error, so the MariaDB code is on the cause.
export function isDuplicateEntry(err: unknown): boolean {
  return (err as { cause?: { code?: unknown } } | null)?.cause?.code === "ER_DUP_ENTRY";
}

export function errorCode(err: unknown): string {
  const { code, cause } = (err ?? {}) as { code?: unknown; cause?: { code?: unknown } };
  return String(cause?.code ?? code ?? "unknown error");
}
