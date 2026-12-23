import Link from "next/link";
import type { ReactNode } from "react";
import { signOutAction } from "@/lib/documents/supabase/actions";

type Props = {
  email: string;
  children: ReactNode;
};

// Frame shared by the signed-in Documents pages.
export function PageShell({ email, children }: Props) {
  return (
    <div className="min-h-screen">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-3">
          <div className="flex items-center gap-6">
            <Link href="/" className="text-[15px] font-semibold tracking-tight text-navy">
              Astral
            </Link>
            <Link href="/documents" className="text-sm font-medium text-slate hover:text-ink">
              Documents
            </Link>
          </div>
          <div className="flex items-center gap-3 text-sm text-slate">
            <span className="hidden sm:inline">{email}</span>
            <form action={signOutAction}>
              <button
                type="submit"
                className="rounded-lg border border-line px-3 py-1.5 text-sm font-medium text-ink hover:bg-mist"
              >
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-6 py-8">{children}</main>
    </div>
  );
}
