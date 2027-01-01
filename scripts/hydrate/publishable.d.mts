export declare function publishable(
  entry: { body?: string; slug: string } | undefined,
  report: Record<string, unknown> | undefined,
  verdict: Record<string, unknown> | undefined,
  hash: (text: string) => string,
): boolean;
