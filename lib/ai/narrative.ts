import "server-only";
import type { Settings } from "@/db/schema";
import type { WeekStats } from "@/lib/report/types";
import { complete, modelFor, PromptTooLargeError, PROVIDERS } from "./providers";
import { periodSystemPrompt, periodUserPrompt, PROMPT_SIZES, systemPrompt, userPrompt, type PeriodWeek, type PromptSize } from "./summary";

/** Writes the week's narrative with the provider and options from settings. `model` is stored with the report. */
export async function generateNarrative(
  stats: WeekStats,
  previousNarrative: string | null,
  notes: string | null,
  settings: Settings,
  apiKey: string | undefined,
) {
  const previous = settings.aiUsePrevious ? previousNarrative : null;
  return write(settings, apiKey, systemPrompt(settings), (size) => userPrompt(stats, previous, notes, size));
}

/** A month/quarter/year summary from that period's saved weekly reports. */
export async function generatePeriodNarrative(periodLabel: string, weeks: PeriodWeek[], settings: Settings, apiKey: string | undefined) {
  return write(settings, apiKey, periodSystemPrompt(settings, periodLabel), (size) => periodUserPrompt(weeks, size));
}

async function write(settings: Settings, apiKey: string | undefined, system: string, userAt: (size: PromptSize) => string) {
  const model = modelFor(settings);
  const text = (await completeFitting()).trim();
  if (!text) throw new Error("The model returned an empty summary.");
  return { text, model: `${PROVIDERS[settings.aiProvider].label} · ${model}` };

  /** Tries the fullest prompt first, then smaller ones while the provider says it's too large. */
  async function completeFitting() {
    let tooLarge: unknown;
    for (const size of PROMPT_SIZES) {
      try {
        return await complete(settings.aiProvider, apiKey, model, { system, user: userAt(size), maxTokens: 16000 });
      } catch (e) {
        if (!(e instanceof PromptTooLargeError)) throw e;
        tooLarge = e;
      }
    }
    throw tooLarge;
  }
}
