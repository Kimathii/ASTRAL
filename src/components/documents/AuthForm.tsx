"use client";

import { useActionState, useId, useState } from "react";
import { useFormStatus } from "react-dom";
import {
  signInWithGoogleAction,
  type AuthState,
} from "@/lib/documents/supabase/actions";

type Props = {
  action: (prev: AuthState, formData: FormData) => Promise<AuthState>;
  submitLabel: string;
  pendingLabel: string;
  autoComplete: "current-password" | "new-password";
  notice?: string;
  googleEnabled: boolean;
};

const inputClass =
  "h-12 w-full rounded-xl border border-line bg-white px-3.5 text-sm text-navy shadow-xs outline-none transition placeholder:text-slate/50 focus:border-blue/50 focus:ring-4 focus:ring-blue/10";

function PasswordVisibilityIcon({ visible }: { visible: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="19"
      height="19"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {visible ? (
        <>
          <path d="M10.733 5.076a10.7 10.7 0 0 1 1.267-.076c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639a17.1 17.1 0 0 1-1.672 2.821" />
          <path d="M14.084 14.158a3 3 0 0 1-4.242-4.242" />
          <path d="M17.479 17.499a10.7 10.7 0 0 1-5.479 1.5c-4.638 0-8.573-3.007-9.964-7.178a1.01 1.01 0 0 1 0-.644 17.1 17.1 0 0 1 4.06-4.61" />
          <path d="m2 2 20 20" />
        </>
      ) : (
        <>
          <path d="M2.036 12.322a1.01 1.01 0 0 1 0-.644C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.964-7.178Z" />
          <circle cx="12" cy="12" r="3" />
        </>
      )}
    </svg>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true">
      <path
        fill="#FFC107"
        d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z"
      />
      <path
        fill="#FF3D00"
        d="m6.306 14.691 6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238C29.211 35.091 26.715 36 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.611 20.083H42V20H24v8h11.303a12 12 0 0 1-4.087 5.571l.003-.002 6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z"
      />
    </svg>
  );
}

function GoogleSubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="flex h-12 w-full items-center justify-center gap-3 rounded-xl border border-line bg-white px-4 text-sm font-semibold text-navy shadow-xs transition hover:border-blue/30 hover:bg-mist disabled:opacity-60"
    >
      <GoogleMark />
      {pending ? "Redirecting to Google..." : "Continue with Google"}
    </button>
  );
}

export function AuthForm({
  action,
  submitLabel,
  pendingLabel,
  autoComplete,
  notice,
  googleEnabled,
}: Props) {
  const [state, formAction, pending] = useActionState(action, null);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const passwordId = useId();
  const isSignup = autoComplete === "new-password";

  return (
    <div>
      <form action={formAction} className="flex flex-col gap-4">
        {notice && (
          <p className="rounded-xl border border-blue/15 bg-ice px-4 py-3 text-sm leading-relaxed text-blue">
            {notice}
          </p>
        )}
        {state?.error && (
          <p
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-relaxed text-red-700"
          >
            {state.error}
          </p>
        )}
        {state?.message && (
          <p
            role="status"
            className="rounded-xl border border-blue/15 bg-ice px-4 py-3 text-sm leading-relaxed text-blue"
          >
            {state.message}
          </p>
        )}

        <label className="flex flex-col gap-1.5 text-sm font-medium text-navy">
          Email
          <input
            name="email"
            type="email"
            required
            autoComplete="email"
            placeholder="you@company.com"
            className={inputClass}
          />
        </label>
        <div className="flex flex-col gap-1.5 text-sm font-medium text-navy">
          <label htmlFor={passwordId}>Password</label>
          <div className="relative">
            <input
              id={passwordId}
              name="password"
              type={passwordVisible ? "text" : "password"}
              required
              minLength={8}
              autoComplete={autoComplete}
              placeholder={isSignup ? "At least 8 characters" : "Enter your password"}
              className={`${inputClass} pr-12`}
            />
            <button
              type="button"
              onClick={() => setPasswordVisible((visible) => !visible)}
              aria-label={passwordVisible ? "Hide password" : "Show password"}
              aria-pressed={passwordVisible}
              aria-controls={passwordId}
              title={passwordVisible ? "Hide password" : "Show password"}
              className="absolute right-1.5 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate transition hover:bg-mist hover:text-navy focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue/30"
            >
              <PasswordVisibilityIcon visible={passwordVisible} />
            </button>
          </div>
          {isSignup && (
            <span className="text-xs font-normal text-slate">Use at least 8 characters.</span>
          )}
        </div>

        <button
          type="submit"
          disabled={pending}
          className="mt-1 flex h-12 w-full items-center justify-center rounded-xl bg-navy px-4 text-sm font-semibold text-white shadow-sm transition hover:bg-navy/95 disabled:opacity-60"
        >
          {pending ? pendingLabel : submitLabel}
        </button>
      </form>

      {googleEnabled && (
        <>
          <div className="my-5 flex items-center gap-3 text-xs text-slate">
            <span className="h-px flex-1 bg-line" />
            or
            <span className="h-px flex-1 bg-line" />
          </div>
          <form action={signInWithGoogleAction}>
            <GoogleSubmitButton />
          </form>
        </>
      )}
    </div>
  );
}
