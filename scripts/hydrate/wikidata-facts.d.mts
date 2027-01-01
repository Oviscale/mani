export declare const FACT_PROPERTIES: Record<string, Record<string, string[]>>;
export declare function factsFor(
  claims: Record<string, unknown>,
  labels: Record<string, string>,
  entityType: string,
  qid: string,
): Array<{ label: string; value: string; as_of: string | null; source_url: string }>;
