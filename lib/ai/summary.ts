import type { Settings } from "@/db/schema";
import type { WeekStats } from "@/lib/report/types";

/** How much detail prompts carry, fullest first; smaller ones are for providers that reject the full prompt as too large. */
export const PROMPT_SIZES = [
  { prBody: 400, commits: 40, week: 2500 },
  { prBody: 120, commits: 15, week: 1000 },
  { prBody: 0, commits: 5, week: 400 },
] as const;

export type PromptSize = (typeof PROMPT_SIZES)[number];

export type PromptOptions = Pick<Settings, "aiTone" | "aiLength" | "aiInstructions">;

const TONE: Record<Settings["aiTone"], string> = {
  professional: "Write in first person, professional but natural, like a status update to a manager.",
  conversational: "Write in first person, warm and conversational, like a message to a manager you work with closely.",
  concise: "Write in first person, plain and to the point, like a busy engineer's status update. No filler.",
};

const LENGTH: Record<Settings["aiLength"], string> = {
  short: "Keep it to 1-2 short paragraphs.",
  medium: "Group related work into 2-4 flowing paragraphs by theme or project.",
  long: "Group related work into 4-6 paragraphs by theme or project, with enough detail for someone outside the team.",
};

export function systemPrompt(opts: PromptOptions): string {
  const parts = [
    "You write the weekly work-update email body for a software engineer, from their GitHub activity.",
    `${TONE[opts.aiTone]} ${LENGTH[opts.aiLength]} Use paragraphs, not per-item bullet points. Treat pull request titles and descriptions as the source of truth for what each change was about; use commit messages only to fill in detail. Describe outcomes in plain language rather than listing PR numbers or commit hashes. If last week's update is provided, avoid repeating it and say "continued" where work carries over.`,
    "Output only the paragraphs of body text: no greeting, no sign-off, no subject line, no headings.",
  ];
  const extra = opts.aiInstructions?.trim();
  if (extra) parts.push(`Additional instructions from the engineer (follow them unless they conflict with the output format):\n${extra}`);
  return parts.join("\n\n");
}

/** Activity as plain text for the prompt, adapted from weekly-report.py's build_email_prompt. */
export function activityPrompt(stats: WeekStats, size: PromptSize = PROMPT_SIZES[0]): string {
  return stats.repos
    .map((r) => {
      const parts = [`Repo '${r.repo}':`];
      for (const pr of r.prs) {
        let line = `- PR #${pr.number} (${pr.status}): ${pr.title}`;
        if (pr.body && size.prBody) line += `\n  ${pr.body.slice(0, size.prBody).replace(/\s+/g, " ")}`;
        parts.push(line);
      }
      if (r.commits.length) {
        parts.push("Commits:");
        parts.push(...r.commits.slice(0, size.commits).map((c) => `- ${c.message}`));
        if (r.commits.length > size.commits) parts.push(`- (and ${r.commits.length - size.commits} more)`);
      }
      if (r.reviews.length) {
        parts.push("Reviewed:");
        parts.push(...r.reviews.map((rv) => `- PR #${rv.prNumber}: ${rv.prTitle}`));
      }
      if (r.releases.length) parts.push(`Released: ${r.releases.map((rel) => rel.tagName).join(", ")}`);
      return parts.join("\n");
    })
    .join("\n\n");
}

export function userPrompt(stats: WeekStats, previousNarrative: string | null, notes: string | null, size?: PromptSize): string {
  const previous = previousNarrative ? `Last week's update, for context:\n\n${previousNarrative}\n\n---\n\n` : "";
  const own = notes ? `My own notes on this week (work GitHub doesn't show, or context; accurate, so work them in):\n\n${notes}\n\n---\n\n` : "";
  const activity = activityPrompt(stats, size) || "(none)";
  return `${previous}${own}Here is my GitHub activity (pull requests and commits) for the week:\n\n${activity}`;
}

const PERIOD_LENGTH: Record<Settings["aiLength"], string> = {
  short: "Keep it to 2-3 paragraphs.",
  medium: "Write 3-5 paragraphs.",
  long: "Write 5-8 paragraphs, with enough detail for someone outside the team.",
};

export type PeriodWeek = { weekStart: string; weekEnd: string; narrative: string | null; stats: WeekStats };

/** System prompt for a month/quarter/year summary written from weekly reports. */
export function periodSystemPrompt(opts: PromptOptions, periodLabel: string): string {
  const parts = [
    `You write a summary of a software engineer's work over ${periodLabel}, for their manager or a performance review, from their weekly updates and GitHub activity.`,
    `${TONE[opts.aiTone]} ${PERIOD_LENGTH[opts.aiLength]} Organize by project or theme, not week by week. Lead with what shipped and why it mattered, then recurring themes (reliability, reviews, collaboration). Use paragraphs, not bullet points, and don't list PR numbers or commit hashes.`,
    "Output only the paragraphs of body text: no greeting, no sign-off, no subject line, no headings.",
  ];
  const extra = opts.aiInstructions?.trim();
  if (extra) parts.push(`Additional instructions from the engineer (follow them unless they conflict with the output format):\n${extra}`);
  return parts.join("\n\n");
}

/** One block per week: its written update if there is one, otherwise its pull requests. */
export function periodUserPrompt(weeks: PeriodWeek[], size: PromptSize = PROMPT_SIZES[0]): string {
  const blocks = weeks.map((w) => {
    const t = w.stats.totals;
    const header = `Week ${w.weekStart} to ${w.weekEnd} (${t.commits} commits, ${t.prsMerged} PRs merged, ${t.reviews} reviews):`;
    const body = w.narrative?.trim()
      ? w.narrative.trim()
      : w.stats.repos
          .filter((r) => r.prs.length)
          .map((r) => `${r.repo}: ${r.prs.map((pr) => `${pr.title} (${pr.status})`).join("; ")}`)
          .join("\n") || "(no pull requests)";
    return `${header}\n${body.slice(0, size.week)}`;
  });
  return `Here are my weekly updates and activity:\n\n${blocks.join("\n\n")}`;
}
