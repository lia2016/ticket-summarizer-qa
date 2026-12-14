const MAX_LENGTH = 5000;
const HISTORY_KEY = "ticket-summarizer.history";
const HISTORY_LIMIT = 10;

const $ = (testId) => document.querySelector(`[data-testid="${testId}"]`);

const form = $("summarize-form");
const input = $("ticket-input");
const counter = $("char-counter");
const button = $("summarize-button");
const spinner = $("loading-indicator");
const inputError = $("input-error");
const errorBanner = $("error-message");
const resultCard = $("result-card");
const historyList = $("history-list");
const historyEmpty = $("history-empty");

const LABELS = {
  billing: "Billing",
  bug: "Bug",
  feature_request: "Feature request",
  account: "Account",
  other: "Other",
};

// ------------------------------------------------------------------ input

function updateCounter() {
  const length = input.value.trim().length;
  counter.textContent = `${input.value.length} / ${MAX_LENGTH}`;
  counter.classList.toggle("over-limit", length > MAX_LENGTH);
}

function validate(text) {
  if (text.length === 0) return "Please paste a ticket first.";
  if (text.length > MAX_LENGTH) return `Ticket is too long: ${text.length} of ${MAX_LENGTH} characters.`;
  return null;
}

function showInputError(message) {
  inputError.textContent = message ?? "";
  inputError.hidden = !message;
  input.setAttribute("aria-invalid", message ? "true" : "false");
}

function setLoading(loading) {
  button.disabled = loading;
  spinner.hidden = !loading;
  button.setAttribute("aria-busy", String(loading));
  button.querySelector(".button-label").textContent = loading ? "Summarizing…" : "Summarize";
}

// ------------------------------------------------------------------ result

function showResult(result) {
  resultCard.hidden = false;
  $("result-summary").textContent = result.summary;

  const category = $("result-category");
  category.textContent = LABELS[result.category] ?? result.category;
  category.dataset.value = result.category;

  const priority = $("result-priority");
  priority.textContent = result.priority;
  priority.dataset.value = result.priority;
  priority.className = `badge priority-${result.priority}`;

  const language = $("result-language");
  language.textContent = result.language.toUpperCase();
  language.dataset.value = result.language;
}

function showServerError(message) {
  errorBanner.textContent = message ?? "";
  errorBanner.hidden = !message;
}

// ------------------------------------------------------------------ history

function loadHistory() {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]");
  } catch {
    return [];
  }
}

function saveHistory(items) {
  localStorage.setItem(HISTORY_KEY, JSON.stringify(items));
}

function addToHistory(ticketText, result) {
  const items = [{ ticketText, result, at: new Date().toISOString() }, ...loadHistory()];
  saveHistory(items.slice(0, HISTORY_LIMIT));
  renderHistory();
}

function renderHistory() {
  const items = loadHistory();
  historyEmpty.hidden = items.length > 0;
  historyList.replaceChildren(
    ...items.map((item, index) => {
      const li = document.createElement("li");
      li.dataset.testid = "history-item";
      li.dataset.index = String(index);

      const itemButton = document.createElement("button");
      itemButton.type = "button";
      itemButton.className = "history-item";
      itemButton.title = "Show this result";
      itemButton.addEventListener("click", () => {
        input.value = item.ticketText;
        updateCounter();
        showResult(item.result);
      });

      const text = document.createElement("span");
      text.className = "history-text";
      text.dataset.testid = "history-text";
      text.textContent = item.ticketText;

      const meta = document.createElement("span");
      meta.className = `badge priority-${item.result.priority}`;
      meta.dataset.testid = "history-priority";
      meta.textContent = item.result.priority;

      itemButton.append(text, meta);
      li.append(itemButton);
      return li;
    }),
  );
}

// ------------------------------------------------------------------ submit

async function summarize(ticketText) {
  const response = await fetch("/api/summarize", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ticketText }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(body?.error?.message ?? `Something went wrong (HTTP ${response.status}).`);
  }
  return body;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const ticketText = input.value.trim();

  const problem = validate(ticketText);
  showInputError(problem);
  if (problem) return;

  showServerError(null);
  setLoading(true);
  try {
    const result = await summarize(ticketText);
    showResult(result);
    addToHistory(ticketText, result);
  } catch (err) {
    resultCard.hidden = true;
    showServerError(err.message);
  } finally {
    setLoading(false);
  }
});

input.addEventListener("input", () => {
  updateCounter();
  if (!inputError.hidden) showInputError(null);
});

$("clear-history").addEventListener("click", () => {
  saveHistory([]);
  renderHistory();
});

updateCounter();
renderHistory();
