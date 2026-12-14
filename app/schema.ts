import { z } from "zod";

/**
 * The response contract for POST /api/summarize.
 * Shared by the app (to validate model output) and by the tests (to validate responses).
 */
export const CATEGORIES = ["billing", "bug", "feature_request", "account", "other"] as const;
export const PRIORITIES = ["low", "medium", "high", "urgent"] as const;

export const SummarySchema = z.object({
  summary: z.string().min(1).describe("One or two sentences, under 40 words, in English"),
  category: z.enum(CATEGORIES),
  priority: z.enum(PRIORITIES),
  language: z
    .string()
    .regex(/^[a-z]{2}$/)
    .describe("ISO 639-1 code of the ticket's language, e.g. en, he, ru"),
});

export type Summary = z.infer<typeof SummarySchema>;

export const MAX_TICKET_LENGTH = 5000;

export type ErrorCode =
  | "EMPTY_INPUT"
  | "INPUT_TOO_LONG"
  | "INVALID_INPUT"
  | "UNSUPPORTED_MEDIA_TYPE"
  | "NOT_FOUND"
  | "LLM_TIMEOUT"
  | "LLM_ERROR";

export interface ErrorBody {
  error: { code: ErrorCode; message: string };
}
