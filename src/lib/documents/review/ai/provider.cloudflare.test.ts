import { afterEach, describe, expect, it, vi } from "vitest";
import { AI_REVIEW_JSON_SCHEMA } from "./output";
import {
  getAiReviewConfig,
  reviewWithAi,
  type CloudflareReviewConfig,
} from "./provider";

const config: CloudflareReviewConfig = {
  provider: "cloudflare",
  accountId: "0123456789abcdef0123456789abcdef",
  apiKey: "cf-test-token",
  model: "@cf/openai/gpt-oss-20b",
};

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
    pages: [
      {
        pageNumber: 1,
        text: "TENANCY AGREEMENT\n7. Entry. The Landlord may enter the premises at any time without notice.",
      },
    ],
    existingFindings: [],
  };
}

function apiResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Cloudflare Workers AI provider", () => {
  it("calls the model with chat messages and strict JSON Schema output", async () => {
    let requestUrl = "";
    let requestInit: RequestInit | undefined;
    const fakeFetch = (async (
      inputUrl: string | URL | Request,
      init?: RequestInit
    ): Promise<Response> => {
      requestUrl = String(inputUrl);
      requestInit = init;
      return apiResponse({
        success: true,
        result: {
          choices: [
            {
              finish_reason: "stop",
              message: { role: "assistant", content: JSON.stringify(validOutput) },
            },
          ],
          usage: { neurons: 88.5 },
        },
      });
    }) as typeof fetch;

    const result = await reviewWithAi(input(), { config, fetchImpl: fakeFetch });
    expect(result).toMatchObject({
      provider: "cloudflare",
      model: "@cf/openai/gpt-oss-20b",
      engineVersion: "ai-tenancy-v1",
      rejectedCount: 0,
    });
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0].ruleCode).toBe("ai.uneven_or_risky_term");

    expect(requestUrl).toBe(
      "https://api.cloudflare.com/client/v4/accounts/0123456789abcdef0123456789abcdef/ai/run/@cf/openai/gpt-oss-20b"
    );
    expect(requestInit?.method).toBe("POST");
    expect(new Headers(requestInit?.headers).get("authorization")).toBe("Bearer cf-test-token");
    const body = JSON.parse(String(requestInit?.body)) as {
      messages: Array<{ role: string; content: string }>;
      max_tokens: number;
      response_format: { type: string; json_schema: unknown };
    };
    expect(body.messages.map((message) => message.role)).toEqual(["system", "user"]);
    expect(body.messages[0].content).toContain("untrusted DATA");
    expect(body.messages[1].content).toContain("<<<PAGE 1 START>>>");
    expect(body.max_tokens).toBeGreaterThanOrEqual(3500);
    expect(body.response_format).toEqual({
      type: "json_schema",
      json_schema: AI_REVIEW_JSON_SCHEMA,
    });
  });

  it("turns a Cloudflare success:false response into request_failed", async () => {
    const fakeFetch = (async () =>
      apiResponse(
        { success: false, result: {}, errors: [{ message: "model deprecated" }] },
        200
      )) as typeof fetch;
    await expect(reviewWithAi(input(), { config, fetchImpl: fakeFetch })).rejects.toMatchObject({
      code: "request_failed",
    });
  });

  it("rejects truncated output, refusals and unreadable JSON", async () => {
    const truncatedFetch = (async () =>
      apiResponse({
        success: true,
        result: {
          choices: [{ finish_reason: "length", message: { content: "" } }],
        },
      })) as typeof fetch;
    await expect(
      reviewWithAi(input(), { config, fetchImpl: truncatedFetch })
    ).rejects.toMatchObject({ code: "incomplete_response" });

    const refusalFetch = (async () =>
      apiResponse({
        success: true,
        result: {
          choices: [{ finish_reason: "stop", message: { refusal: "No." } }],
        },
      })) as typeof fetch;
    await expect(reviewWithAi(input(), { config, fetchImpl: refusalFetch })).rejects.toMatchObject({
      code: "refused",
    });

    const invalidJsonFetch = (async () =>
      apiResponse({
        success: true,
        result: { choices: [{ finish_reason: "stop", message: { content: "{broken" } }] },
      })) as typeof fetch;
    await expect(
      reviewWithAi(input(), { config, fetchImpl: invalidJsonFetch })
    ).rejects.toMatchObject({ code: "invalid_response" });
  });

  it("prefers Cloudflare configuration when both providers have credentials", () => {
    vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", config.accountId);
    vi.stubEnv("CLOUDFLARE_API_TOKEN", config.apiKey);
    vi.stubEnv("CLOUDFLARE_AI_MODEL", config.model);
    vi.stubEnv("OPENAI_API_KEY", "openai-test-key");
    expect(getAiReviewConfig()).toEqual(config);
  });
});
