import "dotenv/config";
import { createApp } from "./app.js";
import { createSummarizerFromEnv } from "./llm.js";

const port = Number(process.env.PORT ?? 3000);
const timeoutMs = Number(process.env.LLM_TIMEOUT_MS ?? 15000);
const summarizer = createSummarizerFromEnv();

createApp({ summarizer, timeoutMs }).listen(port, () => {
  console.log(`Ticket summarizer on http://localhost:${port} (LLM_MODE=${summarizer.mode})`);
});
