"use client";

import { useState } from "react";

// An invented week. `from` lists the activity each paragraph was written from.
const ACTIVITY = [
  { id: "412", ref: "#412", text: "Retry failed payouts with backoff", state: "Merged" },
  { id: "415", ref: "#415", text: "Alert when a payout fails three times", state: "Merged" },
  { id: "98", ref: "#98", text: "Render only visible rows in the invoices table", state: "Merged" },
  { id: "101", ref: "#101", text: "Keep invoice filters in the URL", state: "Merged" },
  { id: "418", ref: "#418", text: "Move image uploads to signed URLs", state: "Open" },
  { id: "417", ref: "#417", text: "Rate-limit password resets", state: "Reviewed" },
  { id: "note", ref: "Note", text: "Led Tuesday's outage review", state: "Added by you" },
];

const UPDATE = [
  { from: ["412", "415"], text: "I made payouts more reliable this week. Failed ones now retry on their own, and the team gets an alert if the same payout fails three times." },
  { from: ["98", "101"], text: "The invoices page now scrolls smoothly with long lists, and filters stay put when you refresh or share the link." },
  { from: ["418"], text: "I also started moving image uploads to signed URLs. That pull request is still open." },
  { from: ["417", "note"], text: "Outside my own work, I reviewed the new rate limit on password resets and led Tuesday's outage review." },
];

export function SampleUpdate() {
  const [selected, setSelected] = useState(0);
  const sources = UPDATE[selected].from;

  return (
    <figure>
      <div className="grid overflow-hidden rounded-xl border border-border bg-surface lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
        <div className="p-3 sm:p-6">
          <h2 className="px-3 text-sm text-muted">The update you send</h2>
          <div className="mt-3 space-y-1">
            {UPDATE.map((p, i) => (
              <button
                key={i}
                type="button"
                aria-pressed={i === selected}
                onClick={() => setSelected(i)}
                onMouseEnter={() => setSelected(i)}
                onFocus={() => setSelected(i)}
                className={`block w-full rounded-lg p-3 text-left text-base leading-relaxed transition-colors sm:text-[17px] ${
                  i === selected ? "bg-accent/12 text-foreground" : "text-muted"
                }`}
              >
                {p.text}
              </button>
            ))}
          </div>
        </div>

        <div className="border-t border-border bg-background/60 p-3 sm:p-6 lg:border-l lg:border-t-0">
          <h2 className="px-3 text-sm text-muted">What it was written from</h2>
          <ul className="mt-3 space-y-1">
            {ACTIVITY.map((a) => {
              const used = sources.includes(a.id);
              return (
                <li
                  key={a.id}
                  className={`grid grid-cols-[3rem_minmax(0,1fr)_auto] items-baseline gap-x-3 rounded-lg px-3 py-2.5 text-sm transition-colors ${
                    used ? "bg-accent/12 text-foreground" : "text-muted"
                  }`}
                >
                  <span className={`font-mono text-xs ${used ? "text-accent" : ""}`}>{a.ref}</span>
                  <span>
                    {a.text}
                    {used && <span className="sr-only"> (used in the selected paragraph)</span>}
                  </span>
                  <span className="text-xs">{a.state}</span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <figcaption className="mt-3 text-sm text-muted">
        A made-up week. Pick a paragraph to see the work behind it.
      </figcaption>
    </figure>
  );
}
