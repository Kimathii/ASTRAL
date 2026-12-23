export interface VersionSummary {
  id: string;
  version: number;
  published: boolean;
  retired_at: string | null;
}

/**
 * The version new documents should start from: the highest version number that
 * is published and not retired. Returns null when a template has no open version.
 */
export function pickLatestOpenVersion<T extends VersionSummary>(versions: T[]): T | null {
  let best: T | null = null;
  for (const candidate of versions) {
    if (!candidate.published || candidate.retired_at !== null) continue;
    if (best === null || candidate.version > best.version) best = candidate;
  }
  return best;
}
