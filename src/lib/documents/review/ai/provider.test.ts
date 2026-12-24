import { describe, expect, it } from "vitest";
import type { ExtractedPage } from "../extract";
import { AiReviewError, reviewWithAi, type AiReviewConfig } from "./provider";

const config: AiReviewConfig = {
  apiKey: "test-key",
  model: "test-model",
  baseUrl: "https://ai.example.test/v1",
};

const pages: ExtractedPage[] = [
  {
    pageNumber: 1,
    text: "TENANCY AGREEMENT\n7. Entry. The Landlord may enter the premises at any time without notice.\nSigned by the parties.",
  },
];

const validOutput = {
  findings: [
    {
      code: "uneven_or_risky_term",
      category: "risk",
      severity: "medium",
      title: "Landlord entry without notice",
      explanation: "The clause permits entry without notice.",
      evidence: "The Landlord may enter the premises at any time without notice.",
      evidence_page: 1,
      clause_reference: "Clause 7",
      suggestion: "Agree reasonable notice periods and permitted reasons for entry.",
    },
  ],
};

function input() {
  return {
    title: "Test tenancy",
    fileName: "tenancy.pdf",
    pages,
    existingFindings: [],
  };
}

function apiResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("reviewWithAi", () => {
  it("uses the Responses API structured-output contract and validates its result", async () => {
    let requestUrl = "";
    let requestInit: RequestInit | undefined;
    const fakeFetch = (async (
      inputUrl: string | URL | Request,
      init?: RequestInit
    ): Promise<Response> => {
      requestUrl = String(inputUrl);
      requestInit = init;
      return apiResponse({
        status: "completed",
        output: [
          {
            type: "message",
            content: [{ type: "output_text", text: JSON.stringify(validOutput) }],
          },
        ],
      });
    }) as typeof fetch;

    const result = await reviewWithAi(input(), { config, fetchImpl: fakeFetch });
    expect(result.engineVersion).toBe("ai-tenancy-v1");
    expect(result.model).toBe("test-model");
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0].ruleCode).toBe("ai.uneven_or_risky_term");
    expect(result.rejectedCount).toBe(0);

    expect(requestUrl).toBe("https://ai.example.test/v1/responses");
    expect(requestInit?.method).toBe("POST");
    expect(new Headers(requestInit?.headers).get("authorization")).toBe("Bearer test-key");
    const body = JSON.parse(String(requestInit?.body)) as {
      model: string;
      store: boolean;
      input: Array<{ role: string; content: string }>;
      text: {
        format: {
          type: string;
          name: string;
          strict: boolean;
          schema: { additionalProperties: boolean };
        };
      };
    };
    expect(body.model).toBe("test-model");
    expect(body.store).toBe(false);
    expect(body.input[0].role).toBe("developer");
    expect(body.input[0].content).toContain("untrusted DATA");
    expect(body.input[1].role).toBe("user");
    expect(body.input[1].content).toContain("<<<PAGE 1 START>>>");
    expect(body.input[1].content).toContain("The Landlord may enter");
    expect(body.text.format).toMatchObject({
      type: "json_schema",
      name: "document_review_findings",
      strict: true,
    });
    expect(body.text.format.schema.additionalProperties).toBe(false);
  });

  it("reports not_configured without making a request when no key is configured", async () => {
    await expect(reviewWithAi(input(), { config: null })).rejects.toMatchObject({
      code: "not_configured",
    });
  });

  it("fails cleanly on a provider refusal", async () => {
    const fakeFetch = (async () =>
      apiResponse({
        status: "completed",
        output: [
          { type: "message", content: [{ type: "refusal", refusal: "Cannot help with that." }] },
        ],
      })) as typeof fetch;
    await expect(reviewWithAi(input(), { config, fetchImpl: fakeFetch })).rejects.toMatchObject({
      code: "refused",
    });
  });

  it("fails cleanly on an incomplete response or HTTP error", async () => {
    const incompleteFetch = (async () =>
      apiResponse({ status: "incomplete", output: [] })) as typeof fetch;
    await expect(
      reviewWithAi(input(), { config, fetchImpl: incompleteFetch })
    ).rejects.toMatchObject({ code: "incomplete_response" });

    const errorFetch = (async () => apiResponse({ error: { message: "bad key" } }, 401)) as typeof fetch;
    await expect(
      reviewWithAi(input(), { config, fetchImpl: errorFetch })
    ).rejects.toMatchObject({ code: "request_failed" });
  });

  it("rejects unparseable model JSON as invalid_response", async () => {
    const fakeFetch = (async () =>
      apiResponse({
        status: "completed",
        output: [
          { type: "message", content: [{ type: "output_text", text: "not json" }] },
        ],
      })) as typeof fetch;
    await expect(reviewWithAi(input(), { config, fetchImpl: fakeFetch })).rejects.toBeInstanceOf(
      AiReviewError
    );
    await expect(
      reviewWithAi(input(), { config, fetchImpl: fakeFetch })
    ).rejects.toMatchObject({ code: "invalid_response" });
  });
});
