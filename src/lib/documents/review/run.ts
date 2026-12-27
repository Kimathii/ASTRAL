import type { ExtractedPage } from "./extract";
import type { NewFinding } from "./rules";
import { runBasicReview } from "./rules";
import {
  AI_TENANCY_ENGINE_VERSION,
  AI_TENANCY_PROFILE_VERSION,
  type UploadDocumentType,
} from "./ai/profile";
import {
  AiReviewError,
  isAiReviewConfigured,
  reviewWithAi,
  type AiReviewProvider,
} from "./ai/provider";

export interface BuildDocumentReviewInput {
  text: string;
  pages: ExtractedPage[];
  title: string;
  fileName: string;
  documentType: UploadDocumentType;
}

export interface BuiltDocumentReview {
  engineVersion: string;
  summary: string;
  findings: NewFinding[];
  aiCompleted: boolean;
  aiProvider: AiReviewProvider | null;
  aiModel: string | null;
  aiRejectedCount: number;
  aiNote: string | null;
}

/** A failed or skipped tenancy AI pass can be retried from the document view. */
export function aiReviewCanBeRetried(summary: string): boolean {
  return (
    summary.includes("AI-assisted review was not configured") ||
    summary.includes("AI-assisted review could not be completed")
  );
}

export async function buildDocumentReview(
  input: BuildDocumentReviewInput
): Promise<BuiltDocumentReview> {
  const basicReview = runBasicReview(input.text);
  let aiFindings: NewFinding[] = [];
  let aiCompleted = false;
  let aiProvider: AiReviewProvider | null = null;
  let aiModel: string | null = null;
  let aiRejectedCount = 0;
  let aiNote: string | null = null;

  if (input.documentType === "tenancy") {
    if (basicReview.findings.some((finding) => finding.ruleCode === "insufficient-readable-text")) {
      aiNote = "AI-assisted review was skipped because there was not enough readable text.";
    } else if (!isAiReviewConfigured()) {
      aiNote = "AI-assisted review was not configured; only the basic checks were run.";
    } else {
      try {
        const aiOutcome = await reviewWithAi({
          title: input.title,
          fileName: input.fileName,
          pages: input.pages,
          existingFindings: basicReview.findings,
        });
        aiFindings = aiOutcome.findings;
        aiCompleted = true;
        aiProvider = aiOutcome.provider;
        aiModel = aiOutcome.model;
        aiRejectedCount = aiOutcome.rejectedCount;
      } catch (error) {
        const code = error instanceof AiReviewError ? error.code : "request_failed";
        console.warn(`[documents] AI-assisted review was not completed (${code}).`);
        aiNote =
          code === "document_too_long"
            ? "AI-assisted review was skipped because the document is too long; only the basic checks were run."
            : "AI-assisted review could not be completed; only the basic checks were saved.";
      }
    }
  }

  const findings = [...basicReview.findings, ...aiFindings];
  const engineVersion = aiCompleted
    ? `${basicReview.engineVersion}+${AI_TENANCY_ENGINE_VERSION}/${AI_TENANCY_PROFILE_VERSION}@${aiProvider ?? "unknown-provider"}:${aiModel ?? "unknown-model"}`
    : basicReview.engineVersion;
  let summary = basicReview.summary;
  if (aiCompleted) {
    summary =
      findings.length === 0
        ? "Basic and AI-assisted review completed. No issues were detected by the checks that ran."
        : `Basic and AI-assisted review completed with ${findings.length} potential ${findings.length === 1 ? "issue" : "issues"} to check.`;
    if (aiRejectedCount > 0) {
      summary +=
        aiRejectedCount === 1
          ? " 1 AI suggestion was discarded because its evidence could not be verified or it repeated an existing finding."
          : ` ${aiRejectedCount} AI suggestions were discarded because their evidence could not be verified or they repeated existing findings.`;
    }
  } else if (aiNote) {
    summary = `${basicReview.summary} ${aiNote}`;
  }

  return {
    engineVersion,
    summary,
    findings,
    aiCompleted,
    aiProvider,
    aiModel,
    aiRejectedCount,
    aiNote,
  };
}
