import "server-only";
import type { Settings } from "@/db/schema";
import type { WeekStats } from "@/lib/report/types";
import { complete, modelFor, PromptTooLargeError, PROVIDERS, type AiKeys, type ProviderId } from "./providers";
import { periodSystemPrompt, periodUserPrompt, PROMPT_SIZES, systemPrompt, userPrompt, type PeriodWeek, type PromptSize } from "./summary";

/** Writes the week's narrative with the provider (or its backup) and options from settings. `model` is stored with the report. */
export async function generateNarrative(
  stats: WeekStats,
  previousNarrative: string | null,
  notes: string | null,
  settings: Settings,
  keys: AiKeys,
) {
  const previous = settings.aiUsePrevious ? previousNarrative : null;
  return write(settings, keys, systemPrompt(settings), (size) => userPrompt(stats, previous, notes, size));
}

/** A month/quarter/year summary from that period's saved weekly reports. */
export async function generatePeriodNarrative(periodLabel: string, weeks: PeriodWeek[], settings: Settings, keys: AiKeys) {
  return write(settings, keys, periodSystemPrompt(settings, periodLabel), (size) => periodUserPrompt(weeks, size));
}

async function write(settings: Settings, keys: AiKeys, system: string, userAt: (size: PromptSize) => string) {
  const { aiProvider: main, aiBackupProvider: backup } = settings;
  try {
    return await writeWith(main, modelFor(settings), keys, system, userAt);
  } catch (e) {
    if (!backup || backup === main || !keys[backup]) throw e;
    console.warn(`ai: ${main} failed, trying ${backup}`);
    try {
      return await writeWith(backup, PROVIDERS[backup].defaultModel, keys, system, userAt);
    } catch (backupError) {
      throw new Error(`${messageOf(e)} The backup failed too: ${messageOf(backupError)}`);
    }
  }
}

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Tries the fullest prompt first, then smaller ones while the provider says it's too large. */
async function writeWith(provider: ProviderId, model: string, keys: AiKeys, system: string, userAt: (size: PromptSize) => string) {
  let tooLarge: unknown;
  for (const size of PROMPT_SIZES) {
    try {
      const text = (await complete(provider, keys[provider], model, { system, user: userAt(size), maxTokens: 16000 })).trim();
      if (!text) throw new Error("The model returned an empty summary.");
      return { text, model: `${PROVIDERS[provider].label} · ${model}` };
    } catch (e) {
      if (!(e instanceof PromptTooLargeError)) throw e;
      tooLarge = e;
    }
  }
  throw tooLarge;
}
