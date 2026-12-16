import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  createCompletion: vi.fn(),
  pingOpenAI: vi.fn(),
  recordAIUsage: vi.fn(),
}));

vi.mock("@workspace/integrations-openai-ai-server", () => ({
  openai: {
    chat: {
      completions: {
        create: mocks.createCompletion,
      },
    },
  },
  getOpenAIFastModel: () => "gpt-6-luna",
  getOpenAIQualityModel: () => "gpt-6.1-sol",
  pingOpenAI: mocks.pingOpenAI,
  OPENAI_API_KEY_ENV: "AI_INTEGRATIONS_OPENAI_API_KEY",
}));

vi.mock("../src/lib/ai-usage", () => ({
  recordAIUsage: mocks.recordAIUsage,
}));

import { callOpenAIWithRetry } from "../src/routes/smart-content/engine";

function completion(content: string | null, finishReason: string) {
  return {
    choices: [{ message: { content }, finish_reason: finishReason }],
    usage: {
      prompt_tokens: 12,
      completion_tokens: 34,
      total_tokens: 46,
    },
  };
}

describe("annual work plan model fallback", () => {
  beforeEach(() => {
    mocks.createCompletion.mockReset();
    mocks.pingOpenAI.mockReset().mockResolvedValue({ ok: true });
    mocks.recordAIUsage.mockReset();
    vi.spyOn(console, "info").mockImplementation(() => undefined);
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("falls back to the quality model when the primary returns empty content", async () => {
    mocks.createCompletion
      .mockResolvedValueOnce(completion(null, "stop"))
      .mockResolvedValueOnce(completion('{"status":"ready"}', "stop"));

    const result = await callOpenAIWithRetry(
      "safe system prompt",
      "safe user prompt",
      {
        model: "gpt-6-luna",
        temperature: 0.3,
        maxTokens: 28000,
        reasoningEffort: "low",
      },
      "annual_work_plan_activities",
      {},
      {
        maxAttempts: 1,
        fallbackModel: "gpt-6.1-sol",
        logCallDiagnostics: true,
      },
    );

    expect(result).toEqual({ status: "ready" });
    expect(mocks.createCompletion).toHaveBeenCalledTimes(2);
    expect(mocks.pingOpenAI).not.toHaveBeenCalled();
    const [primaryRequest, fallbackRequest] = mocks.createCompletion.mock.calls.map(([request]) => request);
    expect(primaryRequest).toMatchObject({
      model: "gpt-6-luna",
      max_completion_tokens: 28000,
      reasoning_effort: "low",
    });
    expect(fallbackRequest).toMatchObject({
      model: "gpt-6.1-sol",
      max_completion_tokens: 16000,
    });
    expect(primaryRequest).not.toHaveProperty("temperature");
    expect(fallbackRequest).not.toHaveProperty("temperature");
    expect(fallbackRequest).toMatchObject({ reasoning_effort: "low" });

    const diagnosticLines = vi.mocked(console.info).mock.calls.map(([message, data]) => `${message} ${data}`);
    expect(diagnosticLines).toHaveLength(2);
    expect(diagnosticLines[0]).toContain('"stage":"annual_work_plan_activities"');
    expect(diagnosticLines[0]).toContain('"fallback_used":false');
    expect(diagnosticLines[0]).toContain('"finish_reason":"stop"');
    expect(diagnosticLines[1]).toContain('"fallback_used":true');
    expect(diagnosticLines[1]).toContain('"prompt_tokens":12');
    expect(diagnosticLines[1]).toContain('"completion_tokens":34');
    expect(diagnosticLines.join(" ")).not.toContain("safe user prompt");
  });

  it("falls back when the primary response ends at the token limit", async () => {
    mocks.createCompletion
      .mockResolvedValueOnce(completion('{"status":"partial"}', "length"))
      .mockResolvedValueOnce(completion('{"status":"complete"}', "stop"));

    const result = await callOpenAIWithRetry(
      "system prompt",
      "user prompt",
      {
        model: "gpt-6-luna",
        temperature: 0.3,
        maxTokens: 20000,
        reasoningEffort: "low",
      },
      "annual_work_plan_core",
      {},
      {
        maxAttempts: 1,
        fallbackModel: "gpt-6.1-sol",
        logCallDiagnostics: true,
      },
    );

    expect(result).toEqual({ status: "complete" });
    expect(mocks.createCompletion).toHaveBeenCalledTimes(2);
    expect(mocks.pingOpenAI).not.toHaveBeenCalled();
    expect(vi.mocked(console.info).mock.calls[0]?.[1]).toContain('"finish_reason":"length"');
    expect(vi.mocked(console.info).mock.calls[1]?.[1]).toContain('"fallback_used":true');
  });
});
