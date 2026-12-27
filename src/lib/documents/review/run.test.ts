import { describe, expect, it } from "vitest";
import { aiReviewCanBeRetried } from "./run";

describe("aiReviewCanBeRetried", () => {
  it("allows retry after an AI pass failed or was not configured", () => {
    expect(
      aiReviewCanBeRetried(
        "Basic review completed with 3 potential issues to check. AI-assisted review could not be completed; only the basic checks were saved."
      )
    ).toBe(true);
    expect(
      aiReviewCanBeRetried(
        "Basic review completed with 3 potential issues to check. AI-assisted review was not configured; only the basic checks were run."
      )
    ).toBe(true);
  });

  it("does not offer retry for completed reviews or non-AI document types", () => {
    expect(
      aiReviewCanBeRetried("Basic and AI-assisted review completed with 6 potential issues to check.")
    ).toBe(false);
    expect(aiReviewCanBeRetried("Basic review completed with 3 potential issues to check.")).toBe(false);
    expect(
      aiReviewCanBeRetried(
        "Basic review completed with one potential issue. AI-assisted review was skipped because the document is too long; only the basic checks were run."
      )
    ).toBe(false);
  });
});
