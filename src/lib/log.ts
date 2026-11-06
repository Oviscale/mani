// Structured JSON logs to stdout. Never pass secrets or connection strings in fields.
type Level = "debug" | "info" | "warn" | "error";

export function log(level: Level, msg: string, fields: Record<string, unknown> = {}): void {
  const line = JSON.stringify({ ts: new Date().toISOString(), level, msg, ...fields });
  if (level === "error" || level === "warn") console.error(line);
  else console.log(line);
}

export function errorFields(e: unknown): Record<string, unknown> {
  if (e instanceof Error) return { errorName: e.name, error: e.message.slice(0, 500) };
  return { error: String(e).slice(0, 500) };
}
