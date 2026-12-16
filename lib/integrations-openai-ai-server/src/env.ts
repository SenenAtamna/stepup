import OpenAI from "openai";

export const OPENAI_API_KEY_ENV = "AI_INTEGRATIONS_OPENAI_API_KEY";
export const OPENAI_BASE_URL_ENV = "AI_INTEGRATIONS_OPENAI_BASE_URL";
export const DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1";
/** Verified through the configured Replit OpenAI integration smoke check. */
export const DEFAULT_FAST_MODEL = "gpt-6-luna";
/** Verified through the configured Replit OpenAI integration smoke check. */
export const DEFAULT_QUALITY_MODEL = "gpt-6.1-sol";

const PING_TTL_MS = 60_000;
const PING_TIMEOUT_MS = 10_000;
const UNSUPPORTED_MODEL_REPLACEMENTS: Record<string, string> = {
  "gpt-4o-mini": DEFAULT_FAST_MODEL,
  "gpt-5-nano": DEFAULT_FAST_MODEL,
  "gpt-4o": DEFAULT_QUALITY_MODEL,
  "gpt-5-mini": DEFAULT_QUALITY_MODEL,
  "gpt-5": DEFAULT_QUALITY_MODEL,
};
const warnedUnsupportedModels = new Set<string>();

let cachedClient: OpenAI | undefined;
const successfulPings = new Map<string, number>();

export function normalizeOpenAIModel(
  configuredModel: string | undefined,
  fallbackModel: string,
  settingName: string,
): string {
  const model = configuredModel?.trim();
  if (!model) return fallbackModel;
  const replacement = UNSUPPORTED_MODEL_REPLACEMENTS[model.toLowerCase()];
  if (!replacement) return model;
  const warningKey = `${settingName}:${model.toLowerCase()}`;
  if (!warnedUnsupportedModels.has(warningKey)) {
    warnedUnsupportedModels.add(warningKey);
    console.warn(
      `[openai] ${settingName} selected an unavailable integration model; using ${replacement}.`,
    );
  }
  return replacement;
}

export function getOpenAIFastModel(): string {
  return normalizeOpenAIModel(
    process.env.AI_INTEGRATIONS_OPENAI_FAST_MODEL,
    DEFAULT_FAST_MODEL,
    "AI_INTEGRATIONS_OPENAI_FAST_MODEL",
  );
}

export function getOpenAIQualityModel(): string {
  return normalizeOpenAIModel(
    process.env.AI_INTEGRATIONS_OPENAI_QUALITY_MODEL,
    DEFAULT_QUALITY_MODEL,
    "AI_INTEGRATIONS_OPENAI_QUALITY_MODEL",
  );
}

export function isOpenAIConfigured(): boolean {
  return Boolean(process.env[OPENAI_API_KEY_ENV]?.trim());
}

export function getOpenAIConfig(): { apiKey: string; baseURL: string } {
  const apiKey = process.env[OPENAI_API_KEY_ENV]?.trim();
  if (!apiKey) {
    throw new Error(
      `${OPENAI_API_KEY_ENV} must be set to a valid OpenAI API key.`,
    );
  }
  const baseURL =
    process.env[OPENAI_BASE_URL_ENV]?.trim() || DEFAULT_OPENAI_BASE_URL;
  return { apiKey, baseURL: baseURL.replace(/\/+$/, "") };
}

export function getOpenAIClient(): OpenAI {
  if (!cachedClient) {
    const { apiKey, baseURL } = getOpenAIConfig();
    cachedClient = new OpenAI({ apiKey, baseURL });
  }
  return cachedClient;
}

export function resetOpenAIClientForTests(): void {
  cachedClient = undefined;
  successfulPings.clear();
  warnedUnsupportedModels.clear();
}

export async function pingOpenAI(
  targetModelOrForce: string | boolean = getOpenAIFastModel(),
  forceArgument = false,
): Promise<{ ok: boolean; latencyMs: number; model?: string; error?: string }> {
  const targetModel =
    typeof targetModelOrForce === "string"
      ? targetModelOrForce
      : getOpenAIFastModel();
  const force = typeof targetModelOrForce === "boolean" ? targetModelOrForce : forceArgument;
  const cachedAt = successfulPings.get(targetModel);
  if (!force && cachedAt !== undefined && Date.now() - cachedAt < PING_TTL_MS) {
    return { ok: true, latencyMs: 0, model: targetModel };
  }

  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PING_TIMEOUT_MS);
  try {
    const client = getOpenAIClient();
    try {
      await client.models.retrieve(targetModel, { signal: controller.signal });
    } catch {
      const probe = await client.chat.completions.create(
        {
          model: targetModel,
          messages: [{ role: "user", content: "Reply OK." }],
          max_completion_tokens: 1,
        },
        { signal: controller.signal },
      );
      if (!probe?.id) {
        return {
          ok: false,
          latencyMs: Date.now() - started,
          model: targetModel,
          error: "empty_response",
        };
      }
    }
    successfulPings.set(targetModel, Date.now());
    return { ok: true, latencyMs: Date.now() - started, model: targetModel };
  } catch (err) {
    const candidate = err as { code?: unknown; name?: unknown; status?: unknown } | null;
    const error =
      controller.signal.aborted ||
      candidate?.name === "AbortError" ||
      candidate?.name === "APIConnectionTimeoutError"
        ? "ai_timeout"
        : typeof candidate?.code === "string" && /^[a-z0-9_-]{1,64}$/i.test(candidate.code)
          ? candidate.code.toLowerCase()
          : typeof candidate?.status === "number"
            ? `provider_http_${candidate.status}`
            : "provider_unavailable";
    return { ok: false, latencyMs: Date.now() - started, model: targetModel, error };
  } finally {
    clearTimeout(timer);
  }
}
