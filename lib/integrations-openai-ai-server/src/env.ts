import OpenAI from "openai";

export const OPENAI_API_KEY_ENV = "AI_INTEGRATIONS_OPENAI_API_KEY";
export const OPENAI_BASE_URL_ENV = "AI_INTEGRATIONS_OPENAI_BASE_URL";
export const DEFAULT_OPENAI_BASE_URL = "https://api.openai.com/v1";
/** Fast default for parent updates, summaries, notes, health checks. */
export const DEFAULT_FAST_MODEL = "gpt-4o-mini";
/** Stronger default for yearly תל"א. Still much faster than gpt-5. */
export const DEFAULT_QUALITY_MODEL = "gpt-4o";

const PING_TTL_MS = 60_000;

let cachedClient: OpenAI | undefined;
let lastPing:
  | { ok: true; at: number; model: string }
  | { ok: false; at: number; error: string }
  | null = null;

export function getOpenAIFastModel(): string {
  return process.env.AI_INTEGRATIONS_OPENAI_FAST_MODEL?.trim() || DEFAULT_FAST_MODEL;
}

export function getOpenAIQualityModel(): string {
  return (
    process.env.AI_INTEGRATIONS_OPENAI_QUALITY_MODEL?.trim() || DEFAULT_QUALITY_MODEL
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
  lastPing = null;
}

export async function pingOpenAI(
  force = false,
): Promise<{ ok: boolean; latencyMs: number; model?: string; error?: string }> {
  if (!force && lastPing?.ok && Date.now() - lastPing.at < PING_TTL_MS) {
    return { ok: true, latencyMs: 0, model: lastPing.model };
  }

  const started = Date.now();
  try {
    const client = getOpenAIClient();
    const model = getOpenAIFastModel();
    try {
      await client.models.retrieve(model);
    } catch {
      const probe = await client.chat.completions.create({
        model,
        messages: [{ role: "user", content: "ping" }],
        max_tokens: 1,
      });
      if (!probe?.id) {
        throw new Error("OpenAI ping returned an empty response");
      }
    }
    lastPing = { ok: true, at: Date.now(), model };
    return { ok: true, latencyMs: Date.now() - started, model };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    lastPing = { ok: false, at: Date.now(), error };
    return { ok: false, latencyMs: Date.now() - started, error };
  }
}
