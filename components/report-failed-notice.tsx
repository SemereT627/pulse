"use client";

import { useState, useTransition } from "react";
import { retryReportAction } from "@/app/(app)/reports/actions";
import { RefreshIcon } from "@/components/icons";
import { buttonClass } from "@/components/ui";

/** Shown on Overview when the last automatic report failed; goes away once that week's report is saved. */
export function ReportFailedNotice({ range, error }: { range: string; error: string }) {
  const [pending, startTransition] = useTransition();
  const [retryError, setRetryError] = useState<string>();

  const retry = () =>
    startTransition(async () => {
      const result = await retryReportAction().catch(() => ({ error: "Couldn't reach Pulse. Try again." }));
      setRetryError(result.error);
    });

  return (
    <div
      role="status"
      className="flex flex-col gap-3 rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="min-w-0">
        <p className="font-medium">
          {retryError ? "Retry failed" : "Automatic report failed"} for {range}
        </p>
        <p className="mt-1 break-words text-muted">{retryError ?? error}</p>
      </div>
      <button type="button" disabled={pending} onClick={retry} className={`${buttonClass} shrink-0 self-start sm:self-auto`}>
        <RefreshIcon className={`size-4 ${pending ? "animate-spin" : ""}`} />
        {pending ? "Retrying…" : "Retry"}
      </button>
    </div>
  );
}
