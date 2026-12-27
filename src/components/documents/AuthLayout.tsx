import Link from "next/link";
import type { ReactNode } from "react";

const HIGHLIGHTS = [
  {
    title: "Guided drafting",
    text: "Build agreements from structured questions and download editable Word copies.",
  },
  {
    title: "Traceable review",
    text: "Basic checks and AI-assisted tenancy findings cite the document text.",
  },
  {
    title: "Private by default",
    text: "Your documents stay owner-scoped in your private workspace.",
  },
];

export function AuthLayout({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-mist">
      <div className="pointer-events-none absolute left-1/2 top-0 h-96 w-[52rem] -translate-x-1/2 rounded-full bg-ice opacity-70 blur-3xl" />

      <header className="relative mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5 sm:px-8 sm:py-6">
        <Link href="/" className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy shadow-sm">
            <span className="h-4 w-4 rounded bg-sky" />
          </span>
          <span>
            <span className="block text-base font-bold tracking-tight text-navy">Astral</span>
            <span className="block text-[10px] font-bold uppercase tracking-[0.18em] text-slate">
              Documents
            </span>
          </span>
        </Link>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-slate transition hover:bg-white hover:text-navy"
        >
          <span aria-hidden="true">←</span> Back to Astral Link
        </Link>
      </header>

      <main className="relative mx-auto flex w-full max-w-6xl flex-1 items-start px-5 pb-10 sm:px-8 lg:items-center lg:pt-4">
        <div className="grid w-full overflow-hidden rounded-3xl border border-line bg-white shadow-[0_28px_70px_-36px_rgba(10,31,68,0.38)] lg:grid-cols-[1.05fr_0.95fr]">
          <section className="relative hidden overflow-hidden bg-navy p-10 text-white lg:flex lg:flex-col lg:justify-between xl:p-12">
            <div className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-blue/40 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-24 -left-24 h-72 w-72 rounded-full bg-sky/20 blur-3xl" />

            <div className="relative">
              <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-sky">
                <span className="h-1.5 w-1.5 rounded-full bg-sky" />
                Workspace access
              </p>
              <h2 className="mt-5 max-w-sm text-3xl font-semibold leading-tight">
                One secure place to create and check legal documents.
              </h2>
              <p className="mt-4 max-w-sm text-sm leading-relaxed text-white/65">
                A focused workspace for property and legal teams — from guided drafts to traceable
                review.
              </p>

              <ul className="mt-8 space-y-5">
                {HIGHLIGHTS.map((item, index) => (
                  <li key={item.title} className="flex gap-3.5">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/10 text-[10px] font-bold text-sky">
                      0{index + 1}
                    </span>
                    <div>
                      <p className="text-sm font-semibold text-white">{item.title}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-white/55">{item.text}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <p className="relative mt-10 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-[11px] leading-relaxed text-white/55">
              Automated checks flag potential issues. They are not legal advice or a substitute for a
              qualified lawyer.
            </p>
          </section>

          <section className="flex flex-col justify-center px-6 py-10 sm:px-12 sm:py-14 lg:px-12 xl:px-14">
            <div className="mx-auto w-full max-w-md">
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-blue">{eyebrow}</p>
              <h1 className="mt-3 text-3xl font-semibold tracking-tight text-navy">{title}</h1>
              <p className="mt-2 text-sm leading-relaxed text-slate">{description}</p>
              <div className="mt-7">{children}</div>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
