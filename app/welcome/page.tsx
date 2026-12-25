import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { SignInButton } from "@/components/sign-in-button";
import { SampleUpdate } from "./sample-update";

const title = "Pulse: your week on GitHub, written up";
const description = "Pulse collects your commits, pull requests and reviews each week and drafts an update for your manager.";

export const metadata: Metadata = {
  title: { absolute: title },
  description,
  alternates: { canonical: "https://pulse.semere.app/" },
  openGraph: { title, description, url: "https://pulse.semere.app/", siteName: "Pulse", type: "website" },
};

const STEPS = [
  { title: "Choose your repos", text: "Sign in, then install the Pulse app on the accounts and organizations whose work should count." },
  { title: "Work as usual", text: "Pulse gathers your activity. Add a note for anything GitHub can't see, like meetings or incidents." },
  { title: "Send your update", text: "On the day you pick, the finished week is saved as a report. Edit the summary, then copy it or download the Markdown." },
];

const ACCESS = [
  { title: "Read-only", text: "Pulse can read code, pull requests and issues where you install it. It can't change anything." },
  { title: "Only your activity", text: "Reports cover your own work. There are no team stats, and other users can't see your data." },
  { title: "Your own AI key", text: "The provider you choose gets that week's activity to write the summary. Skip it and write your own." },
  { title: "Easy to leave", text: "Delete your account in Settings and everything Pulse stored about you goes with it." },
];

// What signed-out visitors see at `/` (rewritten in auth.ts). Public, so nothing here may read the session or the DB.
export default function WelcomePage() {
  return (
    <div className="mx-auto w-full max-w-6xl flex-1 px-4 sm:px-8">
      <header className="flex items-center justify-between py-6">
        <Logo />
        <Link href="/signin" className="text-sm text-muted hover:text-foreground">
          Sign in
        </Link>
      </header>

      <main>
        <section className="pb-12 pt-12 sm:pb-16 sm:pt-20">
          <h1 className="max-w-3xl text-balance font-display text-[2.5rem] font-semibold leading-[1.05] tracking-[-0.04em] sm:text-6xl">
            Your week on GitHub, written up for your manager
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted">
            Pulse collects your commits, pull requests and reviews, then drafts an update in your voice. You edit it and send it.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
            <SignInButton className="px-5 py-3 text-base" />
            <p className="text-sm text-muted">Read-only access, on the repos you choose.</p>
          </div>
        </section>

        <SampleUpdate />

        <section className="pt-20 sm:pt-28">
          <h2 className="font-display text-3xl font-semibold tracking-[-0.03em]">How it works</h2>
          <ol className="mt-8 grid gap-8 md:grid-cols-3 md:gap-10">
            {STEPS.map((s, i) => (
              <li key={s.title}>
                <h3 className="font-medium">
                  {i + 1}. {s.title}
                </h3>
                <p className="mt-2 leading-relaxed text-muted">{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <section className="grid gap-8 pt-20 sm:pt-28 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-12">
          <div>
            <h2 className="font-display text-3xl font-semibold tracking-[-0.03em]">Your code stays yours</h2>
            <p className="mt-3 text-muted">
              The{" "}
              <Link href="/privacy" className="underline underline-offset-4 hover:text-foreground">
                privacy page
              </Link>{" "}
              lists everything Pulse stores.
            </p>
          </div>
          <dl className="grid gap-8 sm:grid-cols-2">
            {ACCESS.map((a) => (
              <div key={a.title}>
                <dt className="font-medium">{a.title}</dt>
                <dd className="mt-2 leading-relaxed text-muted">{a.text}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="flex flex-col items-start gap-6 pb-20 pt-20 sm:pb-28 sm:pt-28">
          <h2 className="max-w-xl text-balance font-display text-3xl font-semibold tracking-[-0.03em]">See what last week looks like</h2>
          <SignInButton className="px-5 py-3 text-base" />
        </section>
      </main>

      <footer className="flex flex-wrap gap-x-6 gap-y-2 border-t border-border py-6 text-sm text-muted">
        <Link href="/privacy" className="hover:text-foreground">
          Privacy
        </Link>
        <a href="https://github.com/SemereT627/pulse" target="_blank" rel="noreferrer" className="hover:text-foreground">
          Source on GitHub
        </a>
      </footer>
    </div>
  );
}
