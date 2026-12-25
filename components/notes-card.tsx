"use client";

import { useState, useTransition } from "react";
import { saveNotesAction } from "@/app/(app)/reports/actions";
import { Panel } from "@/components/ui";
import { MAX_NOTES } from "@/lib/report/types";

/** Notes on work GitHub can't show. Saves on blur, so clicking "Write with AI" saves them first (actions run in order). */
export function NotesCard({ weekStart, notes, hasSummary }: { weekStart: string; notes: string; hasSummary: boolean }) {
  const [text, setText] = useState(notes);
  const [saved, setSaved] = useState(notes);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const dirty = text.trim() !== saved.trim();

  const save = () => {
    if (!dirty) return;
    startTransition(async () => {
      const result = await saveNotesAction(weekStart, text).catch(() => ({ error: "Couldn't reach Pulse. Try again." }));
      setError(result.error);
      if (!result.error) setSaved(text);
    });
  };

  return (
    <Panel title="Notes" action={<span role="status">{pending ? "Saving…" : dirty ? "Not saved" : saved.trim() ? "Saved" : ""}</span>}>
      <p id="notes-hint" className="mb-3 text-sm text-muted">
        Work GitHub can&apos;t see: meetings, incidents, planning, support. Used in the AI summary, not in the Markdown.
        {hasSummary && " Rewrite the summary to include changes."}
      </p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={save}
        maxLength={MAX_NOTES}
        rows={4}
        aria-label="Notes"
        aria-describedby="notes-hint"
        placeholder="Led the outage review on Tuesday. Two days on next quarter's plan."
        className="w-full resize-y rounded-lg border border-border bg-background p-3 text-sm leading-relaxed outline-none focus:border-muted"
      />
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
    </Panel>
  );
}
