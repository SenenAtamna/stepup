import type OpenAI from "openai";
import { getOpenAIClient } from "./env";

/**
 * Lazy OpenAI client. Requires `AI_INTEGRATIONS_OPENAI_API_KEY`.
 * `AI_INTEGRATIONS_OPENAI_BASE_URL` is optional and defaults to api.openai.com.
 */
export const openai: OpenAI = new Proxy({} as OpenAI, {
  get(_target, prop, _receiver) {
    const client = getOpenAIClient();
    const value = Reflect.get(client, prop, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});
