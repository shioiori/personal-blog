function serialize(error: unknown): Record<string, unknown> {
  if (!(error instanceof Error)) return { message: String(error) };
  return {
    name: error.name,
    message: error.message,
    stack: error.stack,
    ...(error.cause ? { cause: serialize(error.cause) } : {}),
  };
}

export function logError(scope: string, error: unknown, context?: Record<string, unknown>) {
  console.error(JSON.stringify({ level: "error", scope, ...context, error: serialize(error) }));
}
