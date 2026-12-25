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

  expect((await generateNarrative(stats, null, "Ran the incident review", settings, "key")).text).toBe("Done.");
  const [full, smaller] = fetch.mock.calls.map(([, init]) => init.body as string);
  expect(smaller.length).toBeLessThan(full.length);
  expect(smaller).toContain("Sign updates");
  expect(smaller).toContain("Ran the incident review");
});

it("explains the limit when even the smallest prompt is too large", async () => {
  const fetch = vi.fn(async () => new Response("{}", { status: 413 }));
  vi.stubGlobal("fetch", fetch);
  await expect(generateNarrative(stats, null, "Ran the incident review", settings, "key")).rejects.toThrow("too much activity");
  expect(fetch).toHaveBeenCalledTimes(3);
});
