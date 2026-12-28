"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { supabaseServer } from "@/lib/documents/supabase/server";

export type AuthState = { error?: string; message?: string } | null;

function readableAuthError(message: string): string {
  if (/fetch failed|network|timed out|timeout|ENOTFOUND|ECONN|EAI_AGAIN/i.test(message)) {
    return "We could not reach Supabase. Check your internet connection and try again.";
  }
  return message;
}

function readCredentials(formData: FormData): { email: string; password: string } | null {
  const email = formData.get("email");
  const password = formData.get("password");
  if (typeof email !== "string" || typeof password !== "string" || !email.trim() || !password) {
    return null;
  }
  return { email: email.trim(), password };
}

async function getSiteOrigin(): Promise<string | null> {
  const configuredSiteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "");
  if (configuredSiteUrl) return configuredSiteUrl;

  const requestHeaders = await headers();
  const requestOrigin = requestHeaders.get("origin");
  if (requestOrigin) return requestOrigin;

  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
  if (!host) return null;
  const protocol =
    requestHeaders.get("x-forwarded-proto") ??
    (/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) ? "http" : "https");
  return `${protocol}://${host}`;
}

export async function signInAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const creds = readCredentials(formData);
  if (!creds) return { error: "Enter your email and password." };
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.signInWithPassword(creds);
  if (error) return { error: readableAuthError(error.message) };
  redirect("/documents");
}

export async function signUpAction(_prev: AuthState, formData: FormData): Promise<AuthState> {
  const creds = readCredentials(formData);
  if (!creds) return { error: "Enter your email and a password." };
  if (creds.password.length < 8) return { error: "Use a password of at least 8 characters." };
  const supabase = await supabaseServer();
  const origin = await getSiteOrigin();
  if (!origin) return { error: "Sign-up is not configured correctly. Please contact support." };
  const { error } = await supabase.auth.signUp({
    ...creds,
    options: { emailRedirectTo: `${origin}/documents/auth/callback` },
  });
  if (error) return { error: readableAuthError(error.message) };
  return { message: "Check your email for a confirmation link." };
}

export async function signOutAction(): Promise<void> {
  const supabase = await supabaseServer();
  await supabase.auth.signOut();
  redirect("/documents/signin");
}

/**
 * Starts the Supabase Google OAuth flow. The button is only shown when the
 * provider is enabled in Supabase Auth.
 */
export async function signInWithGoogleAction(): Promise<void> {
  const supabase = await supabaseServer();
  const origin = await getSiteOrigin();

  if (!origin) redirect("/documents/signin?error=google_failed");

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: `${origin}/documents/auth/callback` },
  });
  if (error || !data.url) redirect("/documents/signin?error=google_failed");
  redirect(data.url);
}
