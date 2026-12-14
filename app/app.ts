import { fileURLToPath } from "node:url";
import express, { type ErrorRequestHandler, type Response } from "express";
import { LlmError, LlmTimeoutError, withTimeout, type Summarizer } from "./llm.js";
import { MAX_TICKET_LENGTH, type ErrorBody, type ErrorCode } from "./schema.js";

export interface AppOptions {
  summarizer: Summarizer;
  timeoutMs: number;
}

function sendError(res: Response, status: number, code: ErrorCode, message: string) {
  const body: ErrorBody = { error: { code, message } };
  res.status(status).json(body);
}

export function createApp({ summarizer, timeoutMs }: AppOptions) {
  const app = express();
  app.disable("x-powered-by");

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", llmMode: summarizer.mode });
  });

  app.post("/api/summarize", express.json({ limit: "100kb" }), async (req, res) => {
    if (!req.is("application/json")) {
      return sendError(res, 415, "UNSUPPORTED_MEDIA_TYPE", "Content-Type must be application/json");
    }

    const ticketText: unknown = req.body?.ticketText;
    if (ticketText !== undefined && typeof ticketText !== "string") {
      return sendError(res, 400, "INVALID_INPUT", "ticketText must be a string");
    }
    const text = (ticketText ?? "").trim();
    if (text.length === 0) {
      return sendError(res, 400, "EMPTY_INPUT", "Ticket text must not be empty");
    }
    if (text.length > MAX_TICKET_LENGTH) {
      return sendError(
        res,
        400,
        "INPUT_TOO_LONG",
        `Ticket text must be at most ${MAX_TICKET_LENGTH} characters (got ${text.length})`,
      );
    }

    try {
      const result = await withTimeout(timeoutMs, (signal) => summarizer.summarize(text, signal));
      res.json(result);
    } catch (err) {
      if (err instanceof LlmTimeoutError) {
        return sendError(res, 504, "LLM_TIMEOUT", "The AI model took too long to answer. Please try again.");
      }
      if (err instanceof LlmError) {
        console.error("[summarize]", err.message);
        return sendError(res, 502, "LLM_ERROR", "The AI model could not summarize this ticket. Please try again.");
      }
      throw err;
    }
  });

  app.use(express.static(fileURLToPath(new URL("./public", import.meta.url))));

  app.use((_req, res) => sendError(res, 404, "NOT_FOUND", "Route not found"));

  const onError: ErrorRequestHandler = (err, _req, res, _next) => {
    // Malformed JSON from express.json()
    if (err?.type === "entity.parse.failed") {
      return sendError(res, 400, "INVALID_INPUT", "Request body is not valid JSON");
    }
    if (err?.type === "entity.too.large") {
      return sendError(res, 400, "INPUT_TOO_LONG", "Request body is too large");
    }
    console.error(err);
    sendError(res, 500, "LLM_ERROR", "Unexpected server error");
  };
  app.use(onError);

  return app;
}
