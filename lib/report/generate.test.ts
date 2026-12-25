import { DrizzleQueryError } from "drizzle-orm/errors";
import { beforeEach, expect, it, vi } from "vitest";
import type { User } from "@/db/schema";
import { weekFrom } from "./week";

const { set, loadWeek } = vi.hoisted(() => ({ set: vi.fn(), loadWeek: vi.fn() }));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/ai/providers", () => ({ aiReady: () => false, getAiKeys: async () => ({}) }));
vi.mock("@/lib/ai/narrative", () => ({ generateNarrative: vi.fn() }));
vi.mock("./load", () => ({ getSettings: async () => ({ mdSections: [] }), loadWeek }));
vi.mock("./markdown", () => ({ toMarkdown: () => "" }));
vi.mock("@/db", () => ({
  db: {
    select: () => ({ from: () => ({ where: async () => [] }) }),
    insert: () => ({ values: () => ({ onConflictDoUpdate: () => ({ returning: async () => [{ weekStart: "2026-12-18" }] }) }) }),
    update: () => ({ set: (values: unknown) => (set(values), { where: async () => {} }) }),
  },
}));

const { runAutoReport } = await import("./generate");
const user = { id: 1, login: "a", name: null } as User;
const week = weekFrom("2026-12-18", "UTC");

beforeEach(() => set.mockClear());

it("keeps why the automatic report failed, and still fails", async () => {
  loadWeek.mockResolvedValue({ stats: { repos: [] }, fetchError: "timeout" });
  await expect(runAutoReport(user, week)).rejects.toThrow("timeout");
  expect(set).toHaveBeenCalledExactlyOnceWith({ reportError: expect.stringContaining("timeout"), reportErrorWeek: "2026-12-18" });
});

it("clears the failure once the report is saved", async () => {
  loadWeek.mockResolvedValue({ stats: { repos: [] }, fetchError: null });
  await runAutoReport(user, week);
  expect(set).toHaveBeenCalledExactlyOnceWith({ reportError: null, reportErrorWeek: null });
});

it("never shows the query or values from a database error", async () => {
  loadWeek.mockRejectedValue(new DrizzleQueryError("select secret", ["token"], new Error("x")));
  await expect(runAutoReport(user, week)).rejects.toThrow();
  expect(set.mock.calls[0][0].reportError).toBe("Pulse had a database problem.");
});
