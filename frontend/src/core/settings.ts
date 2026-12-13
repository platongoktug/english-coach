import { db } from "./db";
import { PROVIDERS, type LLMConfig, type ProviderId } from "./llm";

export type AppSettings = { provider: ProviderId; model: string; keys: Partial<Record<ProviderId, string>>; baseUrl: string };
const DEFAULTS: AppSettings = { provider: "mock", model: "", keys: {}, baseUrl: "https://api.openai.com/v1" };

export async function getSettings(): Promise<AppSettings> {
  const row = await db.settings.get("app");
  if (!row) return { ...DEFAULTS };
  try { return { ...DEFAULTS, ...JSON.parse(row.value) }; } catch { return { ...DEFAULTS }; }
}

export async function saveSettings(patch: Partial<AppSettings>): Promise<AppSettings> {
  const next = { ...(await getSettings()), ...patch };
  await db.settings.put({ key: "app", value: JSON.stringify(next) });
  return next;
}

export async function llmConfig(): Promise<LLMConfig> {
  const s = await getSettings();
  return {
    provider: s.provider,
    model: s.model || PROVIDERS[s.provider].defaultModel,
    apiKey: s.keys[s.provider] || "",
    baseUrl: s.baseUrl,
    maxTokens: 1500,
  };
}
