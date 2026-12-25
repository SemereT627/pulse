import { DrizzleQueryError } from "drizzle-orm/errors";

const MAX_CHARS = 500;

/** Why a report failed, as shown to the user. Database errors quote the query and its values, so those are replaced. */
export function failureText(e: unknown): string {
  if (e instanceof DrizzleQueryError) return "Pulse had a database problem.";
  return ((e instanceof Error && e.message) || "Something went wrong.").slice(0, MAX_CHARS);
}
