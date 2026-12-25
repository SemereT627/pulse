// Two users with overlapping data (same week, same repo, same AI provider) on a real, in-memory Postgres.
// Acting as Alice must never read, send or change anything of Bob's. New tables and actions fail here until covered.
import { PGlite } from "@electric-sql/pglite";
import { eq, getTableColumns, is } from "drizzle-orm";
import { getTableConfig, PgTable, type PgColumn } from "drizzle-orm/pg-core";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { createElement, type ComponentType } from "react";
import { renderToReadableStream } from "react-dom/server.edge";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/db/schema";
import { USER_SNAPSHOT_VERSION, type RepoSnapshot, type UserSnapshot } from "@/lib/report/types";
import { addDays, weekFrom } from "@/lib/report/week";

const state = vi.hoisted(() => ({ userId: null as number | null, db: null as unknown, graphql: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/db", () => ({
  get db() {
    return state.db;
  },
}));
vi.mock("@/auth", () => ({ auth: async () => (state.userId ? { user: { userId: state.userId } } : null), signOut: vi.fn() }));
vi.mock("next/cache", () => ({ refresh: vi.fn() }));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`redirect ${to}`);
  },
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@octokit/graphql", () => ({ graphql: state.graphql }));

const WEEK = "2026-12-18";
const pg = new PGlite();
const db = drizzle(pg, { schema });
state.db = db;

const tables = Object.entries(schema as Record<string, unknown>).filter((e): e is [string, PgTable] => is(e[1], PgTable));
const ownerColumn = (t: PgTable) => (t === schema.users ? schema.users.id : (getTableColumns(t) as Record<string, PgColumn>).userId);

/** Everything stored for one user, by table. */
async function rowsOf(userId: number) {
  const entries = await Promise.all(tables.map(async ([name, t]) => [name, await db.select().from(t).where(eq(ownerColumn(t), userId))] as const));
  return Object.fromEntries(entries);
}

/** A user whose text all contains their name and whose numbers are their own, so a leak shows up as the other's. */
async function seed(name: "alice" | "bob", githubId: number, lines: number) {
  const { encrypt } = await import("@/lib/crypto");
  const [user] = await db
    .insert(schema.users)
    .values({ githubId, login: name, name, avatarUrl: `/${name}.png`, oauthToken: encrypt(`${name}-github-token`), pat: encrypt(`${name}-pat`), reportError: `${name} failed`, reportErrorWeek: WEEK })
    .returning();
  const own = { userId: user.id };
  const [source] = await db
    .insert(schema.sources)
    .values({ ...own, githubNodeId: "shared-repo", owner: `${name}-org`, name: `${name}-repo`, isPrivate: true, defaultBranch: "main", included: true })
    .returning();
  await db.insert(schema.settings).values({ ...own, weekStartDay: 5, aiProvider: "groq", aiInstructions: `${name} instructions`, defaultExtraBranches: [`${name}-dev`], reportAuthor: name });
  await db.insert(schema.aiKeys).values({ ...own, provider: "groq", key: encrypt(`${name}-groq-key`) });
  await db.insert(schema.rateLimit).values({ ...own, remaining: lines, limit: lines, resetAt: new Date() });
  await db.insert(schema.notes).values({ ...own, weekStart: WEEK, body: `${name} note` });

  const repo = `${name}-org/${name}-repo`;
  // The week before too, and enough history for Overview's trend.
  const weeks = Array.from({ length: 10 }, (_, i) => addDays(WEEK, -7 * i));
  await db.insert(schema.snapshots).values(
    weeks.flatMap((weekStart) => {
      const at = `${weekStart}T12:00:00Z`;
      const repoData: RepoSnapshot = {
        branches: ["main"],
        extraAuthors: [],
        commits: [{ oid: `${name}${weekStart}`, message: `${name} commit`, committedDate: at, url: `https://x/${name}`, additions: lines, deletions: lines }],
        releases: [],
      };
      const userData: UserSnapshot = {
        v: USER_SNAPSHOT_VERSION,
        prs: [
          { number: 1, title: `${name} pr`, body: `${name} body`, url: `https://x/${name}`, repo, state: "MERGED", isDraft: false, createdAt: at, mergedAt: at, closedAt: at, additions: lines, deletions: lines, reviewers: [`${name}-reviewer`] },
        ],
        reviews: [],
        issues: [],
      };
      return [
        { ...own, key: `repo:${source.id}`, weekStart, data: repoData },
        { ...own, key: "user", weekStart, data: userData },
      ];
    }),
  );
  const { loadWeek } = await import("@/lib/report/load");
  const { stats } = await loadWeek(user, weekFrom(WEEK, "UTC"));
  await db.insert(schema.reports).values({
    ...own, weekStart: WEEK, weekEnd: addDays(WEEK, 6), stats, narrative: `${name} narrative`, markdown: `${name} markdown`, trigger: "cron",
  });
  return { user, source };
}

let alice: Awaited<ReturnType<typeof seed>>;
let bob: Awaited<ReturnType<typeof seed>>;
const fetchMock = vi.fn();

beforeAll(async () => {
  vi.stubEnv("ENCRYPTION_KEY", Buffer.alloc(32, 1).toString("base64"));
  vi.stubEnv("CRON_SECRET", "secret");
  vi.stubGlobal("fetch", fetchMock);
  await migrate(db, { migrationsFolder: "drizzle" });
});

afterAll(async () => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  await pg.close();
});

beforeEach(async () => {
  await pg.exec("truncate users cascade"); // not delete: reused space would shuffle the row order set below
  // Bob first, so a query that forgets the owner and takes the first row gets his.
  bob = await seed("bob", 2, 777);
  alice = await seed("alice", 1, 111);
  // A week only Bob has a report for.
  const [report] = await db.select().from(schema.reports).where(eq(schema.reports.userId, bob.user.id));
  await db.insert(schema.reports).values({ ...report, id: undefined, weekStart: "2026-01-02", weekEnd: "2026-01-08" });
  state.userId = alice.user.id;

  fetchMock.mockReset().mockImplementation(async (url: string) =>
    String(url).startsWith("https://api.github.com/user")
      ? Response.json({ id: 1, login: "alice" }, { headers: { "x-oauth-scopes": "repo" } })
      : Response.json({ data: [{ id: "model" }], choices: [{ message: { content: "New summary" } }] }),
  );
  state.graphql.mockReset().mockImplementation(async (query: string) => {
    if (!query.includes("repositories(")) throw new Error("offline");
    const node = { id: "shared-repo", name: "renamed", owner: { login: "alice-org" }, isPrivate: true, isArchived: false, pushedAt: null, defaultBranchRef: { name: "main" } };
    return {
      viewer: { repositories: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [node, { ...node, id: "new-repo" }] } },
      rateLimit: { cost: 1, remaining: 5, limit: 10, resetAt: new Date().toISOString() },
    };
  });
});

const expectNoBob = (value: unknown) =>
  // Encrypted values are random base64, which could spell anything.
  expect(JSON.stringify(value, (_, v) => (typeof v === "string" && v.startsWith("v1:") ? "" : v)).toLowerCase()).not.toContain("bob");
const outbound = () => [...fetchMock.mock.calls, ...state.graphql.mock.calls];

const form = (values: Record<string, string>) => {
  const f = new FormData();
  // A forged owner must be ignored.
  for (const [k, v] of Object.entries({ userId: String(bob.user.id), ...values })) f.set(k, v);
  return f;
};
const aiForm = { section: "ai", aiProvider: "groq", aiTone: "concise", aiLength: "short", aiKey: "alice-new-key" };

const reportActions = await import("@/app/(app)/reports/actions");
const settingsActions = await import("@/app/(app)/settings/actions");
const repoActions = await import("@/app/(app)/repositories/manage/actions");

/** Every server action, called with Bob's ids wherever it takes one. `noop`: aimed only at Bob, so nothing may change at all. */
const calls: Record<string, { run: () => Promise<unknown>; noop?: true; reads?: true }> = {
  regenerateWeekAction: { run: () => reportActions.regenerateWeekAction(WEEK) },
  writeSummaryAction: { run: () => reportActions.writeSummaryAction(WEEK) },
  retryReportAction: { run: () => reportActions.retryReportAction() },
  saveSummaryAction: { run: () => reportActions.saveSummaryAction(WEEK, "mine") },
  saveNotesAction: { run: () => reportActions.saveNotesAction(WEEK, "") },
  writePeriodSummaryAction: { run: () => reportActions.writePeriodSummaryAction("month", "2026-12"), reads: true },
  setToggleAction: { run: () => settingsActions.setToggleAction("cronEnabled", false) },
  saveSettingsAction: { run: () => settingsActions.saveSettingsAction({}, form(aiForm)) },
  testProviderAction: { run: () => settingsActions.testProviderAction("groq"), reads: true },
  removeAiKeyAction: { run: () => settingsActions.removeAiKeyAction("groq") },
  savePatAction: { run: () => settingsActions.savePatAction({}, form({ pat: "alice-new-pat" })) },
  removePatAction: { run: () => settingsActions.removePatAction() },
  deleteAccountAction: { run: () => settingsActions.deleteAccountAction("alice") },
  syncReposAction: { run: () => repoActions.syncReposAction() },
  setIncludedAction: { run: () => repoActions.setIncludedAction([bob.source.id], false), noop: true },
  setBranchesAction: { run: () => repoActions.setBranchesAction(bob.source.id, "evil"), noop: true },
};

describe("coverage", () => {
  it("covers every server action", () => {
    const exported = [reportActions, settingsActions, repoActions].flatMap((m) => Object.keys(m));
    expect(Object.keys(calls).sort()).toEqual(exported.sort());
  });

  it("has data for Bob in every table, each owned by a user and deleted with them", async () => {
    for (const [name, rows] of Object.entries(await rowsOf(bob.user.id))) expect(rows, name).not.toHaveLength(0);
    for (const [name, t] of tables) {
      if (t === schema.users) continue;
      const fk = getTableConfig(t).foreignKeys.find((k) => k.reference().foreignTable === schema.users);
      expect(fk?.onDelete, name).toBe("cascade");
    }
  });
});

describe("server actions", () => {
  it.each(Object.keys(calls))("%s, as Alice, leaves Bob alone", async (name) => {
    const { run, noop, reads } = calls[name];
    const [bobBefore, aliceBefore] = [await rowsOf(bob.user.id), await rowsOf(alice.user.id)];
    const result = await run();

    expect((result as { error?: string } | undefined)?.error).toBeUndefined();
    expect(await rowsOf(bob.user.id)).toEqual(bobBefore);
    expectNoBob([result ?? null, outbound()]);
    // The call really did something (or, aimed only at Bob, nothing), so the checks above mean something.
    const aliceAfter = await rowsOf(alice.user.id);
    expectNoBob(aliceAfter);
    if (noop) expect(aliceAfter).toEqual(aliceBefore);
    else if (!reads) expect(aliceAfter).not.toEqual(aliceBefore);
  });

  it.each(Object.keys(calls))("%s does nothing when signed out", async (name) => {
    const before = [await rowsOf(alice.user.id), await rowsOf(bob.user.id)];
    state.userId = null;
    await expect(calls[name].run()).rejects.toThrow("Unauthorized");
    expect([await rowsOf(alice.user.id), await rowsOf(bob.user.id)]).toEqual(before);
    expect(outbound()).toHaveLength(0);
  });

  it("deleting Alice's account removes all her rows", async () => {
    await settingsActions.deleteAccountAction("alice");
    for (const [name, rows] of Object.entries(await rowsOf(alice.user.id))) expect(rows, name).toHaveLength(0);
  });

  it("refuses another account's GitHub token", async () => {
    fetchMock.mockResolvedValue(Response.json({ id: 2, login: "someone" }, { headers: { "x-oauth-scopes": "repo" } }));
    const before = await rowsOf(alice.user.id);
    expect((await settingsActions.savePatAction({}, form({ pat: "x" }))).error).toContain("belongs to @someone");
    expect(await rowsOf(alice.user.id)).toEqual(before);
  });
});

describe("side effects", () => {
  it("decrypts only Alice's AI keys", async () => {
    const { getAiKeys } = await import("@/lib/ai/providers");
    await db.update(schema.aiKeys).set({ provider: "mistral" }).where(eq(schema.aiKeys.userId, bob.user.id));
    expect(await getAiKeys(alice.user.id)).toEqual({ groq: "alice-groq-key" });
  });

  it("a rejected GitHub token is flagged for Alice only", async () => {
    state.graphql.mockRejectedValue(Object.assign(new Error("Bad credentials"), { status: 401 }));
    const before = await rowsOf(bob.user.id);
    await expect(repoActions.syncReposAction()).rejects.toThrow("GitHub rejected");
    expect((await rowsOf(alice.user.id)).users).toMatchObject([{ tokenInvalid: true }]);
    expect(await rowsOf(bob.user.id)).toEqual(before);
  });

  it("a failed report is recorded for Alice only", async () => {
    await db.delete(schema.snapshots).where(eq(schema.snapshots.userId, alice.user.id));
    const before = await rowsOf(bob.user.id);
    expect((await reportActions.retryReportAction()).error).toBe("offline");
    expect((await rowsOf(alice.user.id)).users).toMatchObject([{ reportError: "offline" }]);
    expect(await rowsOf(bob.user.id)).toEqual(before);
  });

  it("Bob's repos don't stop Alice's first sync", async () => {
    const { syncIfEmpty } = await import("@/lib/github/repos");
    await db.delete(schema.sources).where(eq(schema.sources.userId, alice.user.id));
    await syncIfEmpty(alice.user);
    expect((await rowsOf(alice.user.id)).sources).toHaveLength(2);
  });
});

describe("cron", () => {
  it("runs for the named user only", async () => {
    const { GET } = await import("@/app/api/cron/weekly/route");
    await db.delete(schema.reports).where(eq(schema.reports.userId, alice.user.id));
    const before = await rowsOf(bob.user.id);
    const res = await GET(new Request(`https://x/api/cron/weekly?week=${WEEK}&user=alice`, { headers: { authorization: "Bearer secret" } }));
    expect(res.status).toBe(200);
    expect((await rowsOf(alice.user.id)).reports).toHaveLength(1);
    expect(await rowsOf(bob.user.id)).toEqual(before);
    expectNoBob([await res.json(), outbound()]);
  });
});

describe("pages", () => {
  const pages: Record<string, () => Promise<{ default: unknown }>> = {
    layout: () => import("@/app/(app)/layout"),
    overview: () => import("@/app/(app)/page"),
    reports: () => import("@/app/(app)/reports/page"),
    periods: () => import("@/app/(app)/reports/periods/page"),
    repositories: () => import("@/app/(app)/repositories/page"),
    manage: () => import("@/app/(app)/repositories/manage/page"),
    contributors: () => import("@/app/(app)/contributors/page"),
    settings: () => import("@/app/(app)/settings/page"),
  };

  it.each(Object.keys(pages))("%s shows Alice's data and none of Bob's", async (name) => {
    const Page = (await pages[name]()).default as ComponentType<{ searchParams: Promise<Record<string, string>> }>;
    const errors: unknown[] = [];
    const stream = await renderToReadableStream(createElement(Page, { searchParams: Promise.resolve({ week: WEEK }) }), {
      onError: (e) => void errors.push(e),
    });
    await stream.allReady;
    const html = await new Response(stream).text();
    expect(errors).toEqual([]);
    // Summaries shows only totals; the others show names too.
    expect(html.toLowerCase()).toContain(name === "periods" ? "+111" : "alice");
    expectNoBob(html);
    expect(html).not.toMatch(/777|888|Jan 2/); // Bob's lines, both users' added up, and the week only he has
  });
});
