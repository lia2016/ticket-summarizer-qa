import { readFileSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { z } from "zod";
import { CATEGORIES, PRIORITIES, SummarySchema, type Summary } from "./schema.js";
import { SYSTEM_PROMPT, buildUserMessage } from "./prompt.js";

export class LlmTimeoutError extends Error {}
export class LlmError extends Error {}

export interface Summarizer {
  readonly mode: "mock" | "real";
  summarize(ticketText: string, signal: AbortSignal): Promise<Summary>;
}

/** Runs `fn` with an AbortSignal and rejects with LlmTimeoutError after `ms`. */
export async function withTimeout<T>(ms: number, fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new LlmTimeoutError(`The model did not answer within ${ms} ms`));
    }, ms);
  });
  try {
    return await Promise.race([fn(controller.signal), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------- mock mode

interface Fixture {
  id: string;
  ticketText: string;
  response: Summary;
}

const normalize = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();

export function loadFixtures(): Fixture[] {
  const url = new URL("./fixtures/tickets.json", import.meta.url);
  return JSON.parse(readFileSync(url, "utf8")) as Fixture[];
}

/** Magic strings that let API tests trigger failure paths in mock mode. */
export const MOCK_TRIGGERS = {
  timeout: "[mock:timeout]",
  error: "[mock:error]",
} as const;

function detectLanguage(text: string): string {
  if (/[֐-׿]/.test(text)) return "he";
  if (/[Ѐ-ӿ]/.test(text)) return "ru";
  return "en";
}

export function createMockSummarizer(delayMs = 0): Summarizer {
  const byText = new Map(loadFixtures().map((f) => [normalize(f.ticketText), f.response]));

  return {
    mode: "mock",
    async summarize(ticketText, signal) {
      if (ticketText.includes(MOCK_TRIGGERS.timeout)) {
        // Never resolves; the caller's timeout wins.
        await new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason)));
      }
      if (ticketText.includes(MOCK_TRIGGERS.error)) {
        throw new LlmError("Mock model failure");
      }
      if (delayMs > 0) await new Promise((r) => setTimeout(r, delayMs));

      const fixed = byText.get(normalize(ticketText));
      if (fixed) return fixed;

      // Deterministic fallback for any text that is not a fixture.
      const words = ticketText.trim().split(/\s+/);
      return {
        summary: words.slice(0, 20).join(" ") + (words.length > 20 ? "…" : ""),
        category: "other",
        priority: "low",
        language: detectLanguage(ticketText),
      };
    },
  };
}

// ---------------------------------------------------------------- real mode

/**
 * The schema sent to the model: enums and plain strings only, so it stays inside
 * what structured outputs support. The stricter SummarySchema checks the result.
 */
const ModelOutputSchema = z.object({
  summary: z.string(),
  category: z.enum(CATEGORIES),
  priority: z.enum(PRIORITIES),
  language: z.string(),
});

export function createClaudeSummarizer(model: string): Summarizer {
  // Reads ANTHROPIC_API_KEY (or an `ant auth login` profile) from the environment.
  const client = new Anthropic();

  return {
    mode: "real",
    async summarize(ticketText, signal) {
      let response;
      try {
        response = await client.messages.parse(
          {
            model,
            max_tokens: 4000,
            output_config: { effort: "low", format: zodOutputFormat(ModelOutputSchema) },
            system: SYSTEM_PROMPT,
            messages: [{ role: "user", content: buildUserMessage(ticketText) }],
          },
          { signal, maxRetries: 1 },
        );
      } catch (err) {
        if (err instanceof Anthropic.APIUserAbortError) throw err; // our timeout fired
        if (err instanceof Anthropic.APIError) {
          throw new LlmError(`Claude API error ${err.status ?? ""}: ${err.message}`);
        }
        throw err;
      }

      if (response.stop_reason === "refusal") throw new LlmError("The model declined to summarize this ticket");
      if (response.stop_reason === "max_tokens") throw new LlmError("The model's answer was cut off");

      const checked = SummarySchema.safeParse(response.parsed_output);
      if (!checked.success) {
        throw new LlmError(`Model output failed the response schema: ${checked.error.message}`);
      }
      return checked.data;
    },
  };
}

export function createSummarizerFromEnv(env = process.env): Summarizer {
  const mode = env.LLM_MODE ?? "mock";
  if (mode === "mock") return createMockSummarizer(Number(env.MOCK_DELAY_MS ?? 0));
  if (mode === "real") return createClaudeSummarizer(env.LLM_MODEL ?? "claude-haiku-5-5");
  throw new Error(`Unknown LLM_MODE "${mode}" (expected "mock" or "real")`);
}
