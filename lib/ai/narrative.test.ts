import { afterEach, expect, it, vi } from "vitest";
import type { Settings } from "@/db/schema";
import type { WeekStats } from "@/lib/report/types";

vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({ db: {} }));

const { generateNarrative } = await import("./narrative");

const settings = { aiProvider: "groq", aiModel: null, aiTone: "concise", aiLength: "short", aiInstructions: null } as Settings;
const stats = {
  repos: [
    { repo: "o/a", prs: [{ number: 1, status: "merged", title: "Sign updates", body: "x".repeat(400) }], commits: [], reviews: [], releases: [] },
  ],
} as unknown as WeekStats;

afterEach(() => vi.unstubAllGlobals());

it("retries with a smaller prompt when the provider says it's too large", async () => {
  const fetch = vi
    .fn()
    .mockResolvedValueOnce(new Response("{}", { status: 413 }))
    .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: "Done." } }] }));
  vi.stubGlobal("fetch", fetch);

  expect((await generateNarrative(stats, null, "Ran the incident review", settings, { groq: "key" })).text).toBe("Done.");
  const [full, smaller] = fetch.mock.calls.map(([, init]) => init.body as string);
  expect(smaller.length).toBeLessThan(full.length);
  expect(smaller).toContain("Sign updates");
  expect(smaller).toContain("Ran the incident review");
});

it("explains the limit when even the smallest prompt is too large", async () => {
  const fetch = vi.fn(async () => new Response("{}", { status: 413 }));
  vi.stubGlobal("fetch", fetch);
  await expect(generateNarrative(stats, null, "Ran the incident review", settings, { groq: "key" })).rejects.toThrow("too much activity");
  expect(fetch).toHaveBeenCalledTimes(3);
});

const rejected = () => new Response("{}", { status: 401 });
const answer = () => Response.json({ choices: [{ message: { content: "Done." } }] });
const withBackup = { ...settings, aiBackupProvider: "mistral" } as Settings;

it("uses the backup provider, with its own key, when the main one fails", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(rejected()).mockResolvedValueOnce(answer());
  vi.stubGlobal("fetch", fetch);
  const result = await generateNarrative(stats, null, null, withBackup, { groq: "g", mistral: "m" });
  expect(result.model).toContain("Mistral");
  const [url, init] = fetch.mock.calls[1];
  expect(url).toContain("api.mistral.ai");
  expect(init.headers.Authorization).toBe("Bearer m");
});

it.each([
  ["no backup is chosen", settings, { groq: "g", mistral: "m" }],
  ["the backup has no key", withBackup, { groq: "g" }],
])("doesn't contact a second provider when %s", async (_, s, keys) => {
  const fetch = vi.fn(async () => rejected());
  vi.stubGlobal("fetch", fetch);
  await expect(generateNarrative(stats, null, null, s, keys)).rejects.toThrow("Groq rejected the key");
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("reports both errors when both fail", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => rejected()));
  await expect(generateNarrative(stats, null, null, withBackup, { groq: "g", mistral: "m" })).rejects.toThrow(
    /Groq rejected.*backup failed too: Mistral rejected/,
  );
});
