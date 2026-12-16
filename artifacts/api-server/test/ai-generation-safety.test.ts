import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const fixtures = vi.hoisted(() => ({
  createCompletion: vi.fn(),
  recordUsage: vi.fn(),
}));

vi.mock("@workspace/integrations-openai-ai-server", () => ({
  openai: {
    chat: {
      completions: {
        create: fixtures.createCompletion,
      },
    },
  },
  getOpenAIFastModel: () => "gpt-6-luna",
  getOpenAIQualityModel: () => "gpt-6.1-sol",
}));

vi.mock("../src/lib/ai-usage", () => ({
  recordAIUsage: fixtures.recordUsage,
}));

import { callOpenAIWithRetry } from "../src/routes/smart-content/engine";
import { AiGenerationError } from "../src/lib/ai-failure-alerts";

function completion(content: string) {
  return {
    id: "synthetic-completion",
    choices: [{ message: { content }, finish_reason: "stop" }],
  };
}

describe("AI generation safety controls", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "test");
    fixtures.createCompletion.mockReset();
    fixtures.recordUsage.mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("calls the selected model directly with GPT-6 JSON parameters and no fast-model ping", async () => {
    fixtures.createCompletion.mockResolvedValueOnce(completion('{"candidateIds":["goal-a"]}'));

    const result = await callOpenAIWithRetry(
      "Select only approved goal identifiers.",
      '{"candidates":[{"id":"goal-a"}]}',
      { model: "gpt-6-luna", temperature: 0, maxTokens: 64 },
      "ecological_candidate_selection",
      {},
      { maxAttempts: 1, overallTimeoutMs: 1_000 },
    );

    expect(result).toEqual({ candidateIds: ["goal-a"] });
    const [request, options] = fixtures.createCompletion.mock.calls[0] || [];
    expect(request).toMatchObject({
      model: "gpt-6-luna",
      max_completion_tokens: 64,
      response_format: { type: "json_object" },
    });
    expect(request).not.toHaveProperty("temperature");
    expect(options.signal).toBeInstanceOf(AbortSignal);
    expect(options.signal.aborted).toBe(false);
  });

  it("salvages a truncated ecological candidateIds array", async () => {
    fixtures.createCompletion.mockResolvedValueOnce(completion('{"candidateIds":["goal-a","goal-b"'));

    const result = await callOpenAIWithRetry(
      "Select only approved goal identifiers.",
      '{"candidates":[{"id":"goal-a"},{"id":"goal-b"}]}',
      { model: "gpt-6-luna", temperature: 0, maxTokens: 64 },
      "ecological_candidate_selection",
      {},
      { maxAttempts: 1, overallTimeoutMs: 1_000 },
    );

    expect(result).toMatchObject({
      candidateIds: ["goal-a", "goal-b"],
      _salvaged: true,
    });
  });

  it("actively aborts a provider request at its configured timeout", async () => {
    let capturedSignal: AbortSignal | undefined;
    fixtures.createCompletion.mockImplementationOnce(
      (_request: unknown, options: { signal: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          capturedSignal = options.signal;
          options.signal.addEventListener("abort", () => {
            reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
          }, { once: true });
        }),
    );

    await expect(callOpenAIWithRetry(
      "Safe prompt.",
      "Reply with JSON.",
      { model: "gpt-6.1-sol", temperature: 0.2, maxTokens: 32, timeoutMs: 10 },
      "progress_check",
      {},
      { maxAttempts: 1, overallTimeoutMs: 100 },
    )).rejects.toMatchObject({
      name: "AiGenerationError",
      statusCode: 503,
      code: "ai_timeout",
    } satisfies Partial<AiGenerationError>);

    expect(capturedSignal?.aborted).toBe(true);
  });
});
