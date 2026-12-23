import { describe, expect, it } from "vitest";
import { pickLatestOpenVersion } from "./templates";

const v = (id: string, version: number, published: boolean, retired_at: string | null = null) => ({
  id,
  version,
  published,
  retired_at,
});

describe("pickLatestOpenVersion", () => {
  it("picks the highest published version that is not retired", () => {
    const picked = pickLatestOpenVersion([v("a", 1, true), v("b", 2, true), v("c", 3, false)]);
    expect(picked?.id).toBe("b");
  });

  it("skips retired versions", () => {
    const picked = pickLatestOpenVersion([v("a", 1, true), v("b", 2, true, "2026-12-01T00:00:00Z")]);
    expect(picked?.id).toBe("a");
  });

  it("returns null when nothing is open", () => {
    expect(pickLatestOpenVersion([])).toBeNull();
    expect(pickLatestOpenVersion([v("a", 1, false)])).toBeNull();
    expect(pickLatestOpenVersion([v("a", 1, true, "2026-12-01T00:00:00Z")])).toBeNull();
  });

  it("keeps the extra fields of the version it returns", () => {
    const picked = pickLatestOpenVersion([{ ...v("a", 1, true), review_status: "draft" as const }]);
    expect(picked?.review_status).toBe("draft");
  });
});
