import { afterEach, describe, expect, it } from "vitest";
import {
  DEFAULT_FAST_MODEL,
  DEFAULT_OPENAI_BASE_URL,
  DEFAULT_QUALITY_MODEL,
  getOpenAIConfig,
  getOpenAIFastModel,
  getOpenAIQualityModel,
  isOpenAIConfigured,
  resetOpenAIClientForTests,
} from "@workspace/integrations-openai-ai-server";

describe("OpenAI integration env", () => {
  const originalKey = process.env.AI_INTEGRATIONS_OPENAI_API_KEY;
  const originalBase = process.env.AI_INTEGRATIONS_OPENAI_BASE_URL;
  const originalFast = process.env.AI_INTEGRATIONS_OPENAI_FAST_MODEL;
  const originalQuality = process.env.AI_INTEGRATIONS_OPENAI_QUALITY_MODEL;

  afterEach(() => {
    if (originalKey === undefined) delete process.env.AI_INTEGRATIONS_OPENAI_API_KEY;
    else process.env.AI_INTEGRATIONS_OPENAI_API_KEY = originalKey;
    if (originalBase === undefined) delete process.env.AI_INTEGRATIONS_OPENAI_BASE_URL;
    else process.env.AI_INTEGRATIONS_OPENAI_BASE_URL = originalBase;
    if (originalFast === undefined) delete process.env.AI_INTEGRATIONS_OPENAI_FAST_MODEL;
    else process.env.AI_INTEGRATIONS_OPENAI_FAST_MODEL = originalFast;
    if (originalQuality === undefined) delete process.env.AI_INTEGRATIONS_OPENAI_QUALITY_MODEL;
    else process.env.AI_INTEGRATIONS_OPENAI_QUALITY_MODEL = originalQuality;
    resetOpenAIClientForTests();
  });

  it("requires AI_INTEGRATIONS_OPENAI_API_KEY and defaults the public OpenAI base URL", () => {
    delete process.env.AI_INTEGRATIONS_OPENAI_API_KEY;
    delete process.env.AI_INTEGRATIONS_OPENAI_BASE_URL;
    resetOpenAIClientForTests();
    expect(isOpenAIConfigured()).toBe(false);
    expect(() => getOpenAIConfig()).toThrow(/AI_INTEGRATIONS_OPENAI_API_KEY/);

    process.env.AI_INTEGRATIONS_OPENAI_API_KEY = "sk-test-not-a-real-key";
    expect(isOpenAIConfigured()).toBe(true);
    expect(getOpenAIConfig()).toEqual({
      apiKey: "sk-test-not-a-real-key",
      baseURL: DEFAULT_OPENAI_BASE_URL,
    });
  });

  it("uses gpt-4o-mini for fast work and gpt-4o for תל\"א unless overridden", () => {
    delete process.env.AI_INTEGRATIONS_OPENAI_FAST_MODEL;
    delete process.env.AI_INTEGRATIONS_OPENAI_QUALITY_MODEL;
    expect(getOpenAIFastModel()).toBe(DEFAULT_FAST_MODEL);
    expect(getOpenAIQualityModel()).toBe(DEFAULT_QUALITY_MODEL);
    expect(DEFAULT_FAST_MODEL).toBe("gpt-4o-mini");
    expect(DEFAULT_QUALITY_MODEL).toBe("gpt-4o");
  });
});
